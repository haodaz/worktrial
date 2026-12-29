#!/usr/bin/env node
// The web app: a workspace where a candidate does the task (with a built-in AI assistant and an
// activity log), and report pages for the recruiter. Plain Node, no framework.
//   npm start   ->  http://localhost:4173
import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTraceFile, span } from './trace.js';

try { process.loadEnvFile('.env'); } catch { /* the model call will say so */ }
const { ask, explain } = await import('./llm.js');
const { candidateView } = await import('./task.js');
const { evaluate } = await import('./evaluate.js');
const { startTracing, stopTracing } = await import('./futureagi.js');

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(root, 'public');
const SESSIONS = path.join(root, 'runs', 'sessions');
const PORT = Number(process.env.PORT) || 4173;
mkdirSync(SESSIONS, { recursive: true });
setTraceFile(path.join(root, 'runs', 'trace.jsonl'));

const task = JSON.parse(readFileSync(path.join(root, process.env.WORKTRIAL_TASK || 'data/task.json'), 'utf8'));
const baselinePath = path.join(root, 'data', 'baseline.json');
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;

const file = (id) => path.join(SESSIONS, `${id}.json`);
const okId = (id) => /^[\w-]{1,40}$/.test(id);
const load = (id) => (okId(id) && existsSync(file(id)) ? JSON.parse(readFileSync(file(id), 'utf8')) : null);
const save = (s) => writeFileSync(file(s.id), JSON.stringify(s, null, 2));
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
    answer: r?.result.total ?? null, ai_use: r?.ai_use.used ? r.ai_use.total : null, overall: r?.overall.score ?? null,
    review: r?.overall.needs_human_review ?? false, same_work_as: r?.same_work_as || null,
  };
}

const routes = {
  'GET /api/task': () => candidateView(task),

  'GET /api/sessions': () => readdirSync(SESSIONS).filter((f) => f.endsWith('.json')).map((f) => summary(load(f.slice(0, -5)))).sort((a, b) => a.id.localeCompare(b.id)),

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
    return { ...s, task: { title: task.title, materials: task.materials.map((m) => ({ id: m.id, title: m.title })), rubric: task.rubric, planted_errors: task.planted_errors }, baseline: baseline?.result ? { total: baseline.result.total, lines: baseline.result.lines.map((l) => ({ id: l.id, points: l.points })) } : null };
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
    evaluate(task, s).then((report) => save({ ...load(id), status: 'done', report }))
      .catch((e) => { console.error('scoring failed:', explain(e)); save({ ...load(id), status: 'failed', error: explain(e) }); });
    return { ok: true, status: 'scoring' };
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
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await stopTracing(); process.exit(0); });
