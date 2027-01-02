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
const { scoreAnswer } = await import('./score.js');
const { assemble } = await import('./evaluate.js');
const { candidateView } = await import('./task.js');
const { loadSession: load, saveSession: save, listSessions, loadTask, saveTask, listTasks, loadLessons, addLesson, updateLesson, seedDemo, ROOT: root } = await import('./store.js');
const { runEvaluation, runTaskBuild, unfinished, unfinishedTasks, STEPS, TASK_STEPS, DECISIONS, watch } = await import('./agent.js');
const { startTracing, stopTracing } = await import('./futureagi.js');
const { library, safeguards, entry: standard } = await import('./knowhow.js');
const { chat, settleCard } = await import('./desk.js');
const { loadThread, listThreads } = await import('./store.js');

const PUBLIC = path.join(root, 'public');
const PORT = Number(process.env.PORT) || 4173;
setTraceFile(path.join(root, 'runs', 'trace.jsonl'));

const taskOf = (s) => loadTask(s.taskId || 'sample');
function buildInBackground(id) {
  runTaskBuild(id).catch((e) => { console.error(`writing task ${id} stopped:`, explain(e)); const t = loadTask(id); if (t && t.status === 'writing') saveTask({ ...t, status: 'failed', error: explain(e) }); });
}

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
  const t = candidateView(taskOf(session));   // the assistant knows what the candidate knows, nothing more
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
    id: s.id, name: s.profile?.name || '', kind: s.kind || null, taskId: s.taskId || 'sample', status: s.status, startedAt: s.startedAt || null,
    decision: s.decision?.choice || null,
    answer: r?.result.total ?? null, ai_use: r?.ai_use.used ? r.ai_use.total : null, overall: r?.overall.score ?? null,
    review: r?.overall.needs_human_review ?? false, same_work_as: r?.same_work_as || null,
  };
}

const routes = {
  // What a candidate may see of a task: never the scoring guide or the planted errors.
  'GET /api/tasks/:id/candidate': (req, id) => {
    const t = loadTask(id);
    return t?.status === 'ready' ? { id: t.id, ...candidateView(t) } : [404, { error: 'This task is not open.' }];
  },

  // The recruiter's view of one task: everything, including what candidates never see.
  'GET /api/tasks/:id': (req, id) => {
    const t = loadTask(id);
    if (!t) return [404, { error: 'No such task.' }];
    const cite = (r) => { const e = r.basis ? standard(r.basis.id) : null; return e ? { ...r, basis: { ...r.basis, code: e.code, title: e.title, url: e.reader_url || e.official_url, point: e.key_points.find((k) => k.clause === r.basis.clause)?.point || '' } } : r; };
    return { id: t.id, status: t.status, title: t.title, role: t.role || t.source?.role, brief: t.brief, deliverable: t.deliverable, materials: t.materials || [], planted_errors: t.planted_errors || [], rubric: (t.rubric || []).map(cite),
      standards: (t.standards || []).map((e) => ({ id: e.id, code: e.code, title: e.title })), baseline: t.baseline ? { total: t.baseline.result.total, range: t.baseline.result.range || null, answer: t.baseline.answer, quotes: t.baseline.result.quotes, briefed: t.baseline.briefed ? { total: t.baseline.briefed.result.total, range: t.baseline.briefed.result.range || null, answer: t.baseline.briefed.answer, quotes: t.baseline.briefed.result.quotes } : null } : null, source: t.source || null,
      submissions: listSessions().filter((s) => (s.taskId || 'sample') === t.id).map(summary) };
  },

  'GET /api/tasks': () => listTasks().map((t) => ({ id: t.id, status: t.status, title: t.title || null, role: t.role || t.source?.role || '', error: t.error || null,
    standards: (t.standards || []).map((e) => e.code),
    baseline: t.baseline?.result?.total ?? null, briefed: t.baseline?.briefed?.result?.total ?? null, planted_errors: t.planted_errors?.length ?? null,
    progress: TASK_STEPS.map(([key, label]) => ({ key, label, done: t.status === 'ready' || t.build?.[key] !== undefined })) })),

  // A new task, written live from a company brief and a role.
  'POST /api/tasks': async (req) => {
    const b = await readBody(req);
    const brief = clip(b.brief, 6000).trim(), role = clip(b.role, 200).trim();
    if (brief.length < 80 || !role) return [400, { error: 'Give a role and a company brief of at least a few sentences.' }];
    const t = { id: `t-${randomUUID().slice(0, 8)}`, status: 'writing', createdAt: new Date().toISOString(), source: { brief, role } };
    saveTask(t);
    buildInBackground(t.id);
    return { id: t.id };
  },

  'POST /api/tasks/:id/retry': (req, id) => {
    const t = loadTask(id);
    if (!t || t.status !== 'failed') return [409, { error: 'Nothing to retry.' }];
    saveTask({ ...t, status: 'writing', error: undefined });
    buildInBackground(id);
    return { ok: true };
  },

  // ---- The recruiter's desk: a conversation with the agent.
  'POST /api/desk/chat': async (req) => {
    const b = await readBody(req);
    const message = clip(b.message, 8000).trim();
    if (!message) return [400, { error: 'Type a message first.' }];
    return chat(clip(b.thread, 60) || null, message, { lang: b.lang === 'zh' ? 'zh' : 'en' });
  },
  'GET /api/desk/threads': () => listThreads().map((t) => ({ id: t.id, title: t.title, updatedAt: t.updatedAt })).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 30),
  'GET /api/desk/threads/:id': (req, id) => { const t = loadThread(id); return t ? { id: t.id, title: t.title, turns: t.turns } : [404, { error: 'No such conversation.' }]; },
  // A card is only a proposal. This is where the recruiter's click turns it into an action.
  'POST /api/desk/confirm': async (req) => {
    const b = await readBody(req);
    const card = settleCard(clip(b.thread, 60), clip(b.card, 60), b.accept === true);
    if (card.status !== 'confirmed') return { card };
    if (card.action === 'new_task') {
      const t = { id: `t-${randomUUID().slice(0, 8)}`, status: 'writing', createdAt: new Date().toISOString(), source: { brief: card.brief, role: card.role } };
      saveTask(t);
      buildInBackground(t.id);
      return { card, task: t.id };
    }
    const status = await runEvaluation(card.submission_id, { decision: { choice: card.choice, note: card.note } });
    return { card, submission: card.submission_id, recorded: status === 'succeeded' };
  },
  'GET /api/desk/home': () => {
    const ss = listSessions(), ts = listTasks();
    return {
      waiting: ss.filter((s) => s.status === 'awaiting_decision').map(summary),
      working: ss.filter((s) => s.status === 'scoring').length + ts.filter((t) => t.status === 'writing').length,
      review: ss.filter((s) => s.report?.overall.needs_human_review && !s.decision).length,
      submissions: ss.length, tasks: ts.filter((t) => t.status === 'ready').length,
    };
  },

  // The scorer's own exam record and its lessons book.
  'GET /api/school': () => {
    const read = (f, d) => { try { return JSON.parse(readFileSync(path.join(root, 'data', 'school', f), 'utf8')); } catch { return d; } };
    return { record: read('record.json', null), ladder: read('ladder.json', null), lessons: [...read('lessons.json', []), ...loadLessons()] };
  },

  // The know-how library and the map from each safeguard to the rules behind it.
  'GET /api/rules': () => ({ ...safeguards(), entries: library().map(({ id, code, title, jurisdiction, kind, status, status_note, scope, key_points, official_url, reader_url, verified_on, pack }) => ({ id, code, title, jurisdiction, kind, status, status_note, scope, key_points, url: reader_url || official_url, verified_on, pack })) }),

  'GET /api/sessions': () => listSessions().map(summary).sort((a, b) => a.id.localeCompare(b.id)),

  'POST /api/sessions': async (req) => {
    const b = await readBody(req);
    const t = loadTask(clip(b.taskId, 60) || 'sample');
    if (t?.status !== 'ready') return [404, { error: 'This task is not open.' }];
    const s = {
      id: `s-${randomUUID().slice(0, 8)}`, taskId: t.id, status: 'working', startedAt: new Date().toISOString(),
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
    const task = taskOf(s), base = task.baseline?.result;
    return { ...rest, progress, decisions: DECISIONS, task: { id: task.id, title: task.title, materials: task.materials.map((m) => ({ id: m.id, title: m.title })), rubric: task.rubric.map((r) => { const e = r.basis ? standard(r.basis.id) : null; return e ? { ...r, basis: { ...r.basis, code: e.code, title: e.title, url: e.reader_url || e.official_url, point: e.key_points.find((k) => k.clause === r.basis.clause)?.point || '' } } : r; }), planted_errors: task.planted_errors }, baseline: base ? { total: base.total, lines: base.lines.map((l) => ({ id: l.id, points: l.points })), briefed: task.baseline.briefed ? { total: task.baseline.briefed.result.total, lines: task.baseline.briefed.result.lines.map((l) => ({ id: l.id, points: l.points })) } : null } : null };
  },

  'POST /api/sessions/:id/events': async (req, id) => {
    const s = load(id);
    if (!s || s.status !== 'working') return [409, { error: 'This session is closed.' }];
    const b = await readBody(req), task = taskOf(s);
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

  // The recruiter disagrees with one line. The note becomes a lesson for the scorer; the answer's
  // score is then read again with it. The recruiter corrects the ruler, never the number.
  'POST /api/sessions/:id/corrections': async (req, id) => {
    const s = load(id);
    if (!s?.report) return [404, { error: 'No report for this submission.' }];
    if (s.status !== 'awaiting_decision') return [409, { error: 'Corrections are taken while the report is waiting for a decision.' }];
    if (s.report.same_work_as) return [409, { error: `This report is shared with ${s.report.same_work_as}. Correct it there.` }];
    if (!s.eval?.prepare) return [409, { error: 'This report was not produced by the agent workflow, so it cannot be read again here.' }];
    const b = await readBody(req), line = s.report.result.lines.find((l) => l.id === b.line_id);
    const note = clip(b.note, 400).trim();
    if (!line) return [400, { error: 'No such line.' }];
    if (note.length < 12) return [400, { error: 'Say in a sentence what the scorer should have seen.' }];
    const task = taskOf(s), was = { points: line.points, level: line.level, total: s.report.result.total };
    const lesson = addLesson({ task_id: task.id, session_id: id, line_id: line.id, from: clip(b.by, 60).trim() || 'the recruiter', found_by: 'A recruiter\'s correction on a report',
      went_wrong: `On "${line.title}" the scorer gave ${line.points ?? 'no points'}${line.level ? ` (${line.level})` : ''}. The recruiter disagreed.`, rule: note, where: `loaded whenever "${task.title}" is scored`, re_exam: 'Not read again yet.' });
    try {
      const result = await scoreAnswer(taskOf(s), s.eval.prepare.work.answer, { figures: s.eval.figures });
      const now = result.lines.find((l) => l.id === line.id);
      const report = assemble({ id, ...s.eval.prepare, guard: s.eval.guard, figures: s.eval.figures, result, process: s.eval.process, ai_use: s.eval.ai_use });
      const next = load(id); next.eval.result = result; next.report = report; save(next);
      updateLesson(lesson.id, (l) => { l.re_exam = `Read again with this correction: the line went from ${was.points ?? 'no points'} to ${now.points ?? 'no points'}, the answer from ${was.total} to ${result.total}. Every quote was checked again.`; });
      return { ok: true, lesson: lesson.id, line: { was: was.points, now: now.points }, total: { was: was.total, now: result.total } };
    } catch (e) { return [502, { error: `The correction is saved as ${lesson.id}, but reading the answer again failed: ${explain(e)}` }]; }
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
    const page = { '/': 'desk.html', '/overview': 'index.html', '/work': 'work.html', '/report': 'report.html', '/rules': 'rules.html', '/school': 'school.html', '/task': 'task.html', '/about': 'about.html' }[url.pathname] || url.pathname.slice(1);
    const target = path.join(PUBLIC, path.normalize(page));
    if (!target.startsWith(PUBLIC) || !existsSync(target)) return send(res, 404, 'Not found', 'text/plain');
    return send(res, 200, readFileSync(target, 'utf8'), TYPES[path.extname(target)] || 'text/plain');
  } catch (e) {
    return send(res, 500, { error: explain(e) });
  }
}).listen(PORT, async () => {
  const traced = await startTracing();
  console.log(`Work Trial is running at http://localhost:${PORT}${traced ? ' (tracing to Future AGI)' : ''}`);
  const seeded = seedDemo();
  if (seeded) console.log(`  loaded ${seeded} sample reports (fictional candidates, from one real run). Run "npm run testset -- --agent" to replace them with your own.`);
  // Anything that was being evaluated when the server last stopped carries on from its checkpoint.
  for (const id of unfinished()) { console.log(`  resuming ${id}`); save({ ...load(id), status: 'scoring', error: undefined }); evaluateInBackground(id); }
  for (const id of unfinishedTasks()) { console.log(`  resuming task ${id}`); buildInBackground(id); }
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await stopTracing(); process.exit(0); });
