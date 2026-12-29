#!/usr/bin/env node
// The web app: a workspace where a candidate does the task (with a built-in AI assistant and an
// activity log), and report pages for the recruiter. Plain Node, no framework.
//   npm start   ->  http://localhost:4173
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTraceFile, span } from './trace.js';

try { process.loadEnvFile('.env'); } catch { /* the model call will say so */ }
const { ask, explain } = await import('./llm.js');
const { candidateView } = await import('./task.js');
const { loadSession: load, saveSession: save, listSessions, loadTask, ROOT: root } = await import('./store.js');
const { runEvaluation, unfinished, STEPS, DECISIONS, watch } = await import('./agent.js');
const { startTracing, stopTracing } = await import('./futureagi.js');

const PUBLIC = path.join(root, 'public');
const PORT = Number(process.env.PORT) || 4173;
setTraceFile(path.join(root, 'runs', 'trace.jsonl'));

const task = loadTask('sample');
const baselinePath = path.join(root, 'data', 'baseline.json');
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;

// Run the agent for one session in the background. It is safe to call again after a stop.
function evaluateInBackground(id, extra) {
  runEvaluation(id, extra).catch((e) => { console.error(`evaluation of ${id} stopped:`, explain(e)); const s = load(id); if (s && s.status === 'scoring') save({ ...s, status: 'failed', error: explain(e) }); });
}
watch((id, step, how) => console.log(`  ${id}  ${step}: ${how}`));

const seconds = (s) => Math.round((Date.now() - new Date(s.startedAt).getTime()) / 1000);

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const send = (res, code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', (c) => { data += c; if (data.length > 200_000) { reject(new Error('Too much data.')); req.destroy(); } });
  req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('That was not valid JSON.')); } });
});
const clip = (v, n) => String(v ?? '').slice(0, n);

const EVENT_FIELDS = { open_material: ['id'], type: ['chars'], paste: ['chars', 'source'] };

async function assistantReply(session, q) {
  const t = candidateView(task);   // the assistant knows what the candidate knows, nothing more
  const history = session.chat.map((c) => `Candidate: ${c.q}\nYou: ${c.a}`).join('\n\n');
  return ask({
    step: 'assistant', maxTokens: 4000,
    system: 'You are an AI assistant built into a workspace where someone is doing a written work task. Help with what they ask, using the task and materials below. Be direct and keep replies under 180 words unless asked for more. Plain text, no Markdown headings.',
    user: `## ${t.title}\n${t.brief}\nHand in: ${t.deliverable}\n\n${t.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}\n\n${history ? `## Conversation so far\n${history}\n\n` : ''}## The candidate now asks\n${q}`,
  });
}

function summary(s) {
  const r = s.report;
  return {
    id: s.id, name: s.profile?.name || '', kind: s.kind || null, status: s.status, startedAt: s.startedAt || null,
    decision: s.decision?.choice || null,
    answer: r?.result.total ?? null, ai_use: r?.ai_use.used ? r.ai_use.total : null, overall: r?.overall.score ?? null,
    review: r?.overall.needs_human_review ?? false, same_work_as: r?.same_work_as || null,
  };
}

const routes = {
  'GET /api/task': () => candidateView(task),

  'GET /api/sessions': () => listSessions().map(summary).sort((a, b) => a.id.localeCompare(b.id)),

  'POST /api/sessions': async (req) => {
    const b = await readBody(req);
    const s = {
      id: `s-${randomUUID().slice(0, 8)}`, status: 'working', startedAt: new Date().toISOString(),
      profile: { name: clip(b.name, 80), gender: clip(b.gender, 30), age: Number(b.age) || null, school: clip(b.school, 120), photo: clip(b.photo, 120) },
      answer: '', events: [], chat: [],
    };
    save(s);
    return { id: s.id };
  },

  'GET /api/sessions/:id': (req, id) => {
    const s = load(id);
    if (!s) return [404, { error: 'No such session.' }];
    const { eval: saved, ...rest } = s;   // the working state stays on the server; the page gets the report and the progress
    const progress = STEPS.map(([key, label]) => ({ key, label, done: key === 'report' ? Boolean(s.report) : saved?.[key] !== undefined || Boolean(saved?.same_work_as && saved?.prepare) }));
    return { ...rest, progress, decisions: DECISIONS, task: { title: task.title, materials: task.materials.map((m) => ({ id: m.id, title: m.title })), rubric: task.rubric, planted_errors: task.planted_errors }, baseline: baseline?.result ? { total: baseline.result.total, lines: baseline.result.lines.map((l) => ({ id: l.id, points: l.points })) } : null };
  },

  'POST /api/sessions/:id/events': async (req, id) => {
    const s = load(id);
    if (!s || s.status !== 'working') return [409, { error: 'This session is closed.' }];
    const b = await readBody(req);
    for (const e of (Array.isArray(b.events) ? b.events : []).slice(0, 50)) {
      if (!EVENT_FIELDS[e.type]) continue;   // ai_ask, ai_insert and submit are written by the server only
      const rec = { t: seconds(s), type: e.type };
      if (e.type === 'open_material') { if (!task.materials.some((m) => m.id === e.id)) continue; rec.id = e.id; }
      else { rec.chars = Math.max(0, Math.round(Number(e.chars) || 0)); if (!rec.chars) continue; }
      if (e.type === 'paste') rec.source = ['assistant', 'materials'].includes(e.source) ? e.source : 'outside';
      s.events.push(rec);
    }
    if (typeof b.draft === 'string') s.answer = clip(b.draft, 20000);
    save(s);
    return { ok: true };
  },

  'POST /api/sessions/:id/ask': async (req, id) => {
    const s = load(id);
    if (!s || s.status !== 'working') return [409, { error: 'This session is closed.' }];
    const q = clip((await readBody(req)).q, 2000).trim();
    if (!q) return [400, { error: 'Type a question first.' }];
    if (s.chat.length >= 20) return [429, { error: 'That is the limit of 20 questions for one task.' }];
    const turn = s.chat.length + 1, t = seconds(s);
    const a = await span('assistant', { kind: 'run', session: id, turn }, () => assistantReply(s, q));
    const now = load(id);   // events may have arrived while the model was thinking
    now.chat.push({ turn, t, q, a });
    now.events.push({ t, type: 'ai_ask', turn });
    save(now);
    return { turn, a };
  },

  'POST /api/sessions/:id/insert': async (req, id) => {
    const s = load(id);
    if (!s || s.status !== 'working') return [409, { error: 'This session is closed.' }];
    const b = await readBody(req);
    const c = s.chat.find((x) => x.turn === Number(b.turn));
    if (!c) return [400, { error: 'No such reply.' }];
    s.events.push({ t: seconds(s), type: 'ai_insert', turn: c.turn, chars: c.a.length });
    save(s);
    return { ok: true };
  },

  'POST /api/sessions/:id/submit': async (req, id) => {
    const s = load(id);
    if (!s) return [404, { error: 'No such session.' }];
    if (s.status !== 'working') return { ok: true, status: s.status };
    const b = await readBody(req);
    s.answer = clip(b.answer, 20000);
    if (s.answer.trim().length < 40) return [400, { error: 'The answer is too short to hand in.' }];
    s.events.push({ t: seconds(s), type: 'submit' });
    s.status = 'scoring';
    save(s);
    evaluateInBackground(id);
    return { ok: true, status: 'scoring' };
  },

  // The recruiter's decision closes the run. Until then the report is only advice.
  'POST /api/sessions/:id/decision': async (req, id) => {
    const s = load(id);
    if (!s) return [404, { error: 'No such session.' }];
    if (s.status !== 'awaiting_decision') return [409, { error: 'This submission is not waiting for a decision.' }];
    const b = await readBody(req);
    if (!DECISIONS[b.choice]) return [400, { error: 'Choose one of the decisions.' }];
    const status = await runEvaluation(id, { decision: { choice: b.choice, note: clip(b.note, 500) } });
    return { ok: status === 'succeeded', status: load(id).status };
  },

  'POST /api/sessions/:id/retry': (req, id) => {
    const s = load(id);
    if (!s || s.status !== 'failed') return [409, { error: 'Nothing to retry.' }];
    save({ ...s, status: 'scoring', error: undefined });
    evaluateInBackground(id);
    return { ok: true };
  },
};

function match(method, pathname) {
  for (const [key, fn] of Object.entries(routes)) {
    const [m, pattern] = key.split(' ');
    if (m !== method) continue;
    const re = new RegExp(`^${pattern.replace(':id', '([\\w-]+)')}$`);
    const hit = pathname.match(re);
    if (hit) return (req) => fn(req, hit[1]);
  }
  return null;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const handler = match(req.method, url.pathname);
    if (handler) {
      const out = await handler(req);
      return Array.isArray(out) && out.length === 2 && typeof out[0] === 'number' ? send(res, out[0], out[1]) : send(res, 200, out);
    }
    if (req.method !== 'GET') return send(res, 404, { error: 'Not found.' });
    const page = { '/': 'index.html', '/work': 'work.html', '/report': 'report.html' }[url.pathname] || url.pathname.slice(1);
    const target = path.join(PUBLIC, path.normalize(page));
    if (!target.startsWith(PUBLIC) || !existsSync(target)) return send(res, 404, 'Not found', 'text/plain');
    return send(res, 200, readFileSync(target, 'utf8'), TYPES[path.extname(target)] || 'text/plain');
  } catch (e) {
    return send(res, 500, { error: explain(e) });
  }
}).listen(PORT, async () => {
  const traced = await startTracing();
  console.log(`Work Trial is running at http://localhost:${PORT}${traced ? ' (tracing to Future AGI)' : ''}`);
  // Anything that was being evaluated when the server last stopped carries on from its checkpoint.
  for (const id of unfinished()) { console.log(`  resuming ${id}`); save({ ...load(id), status: 'scoring', error: undefined }); evaluateInBackground(id); }
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await stopTracing(); process.exit(0); });
