// Where things live on disk. Sessions (one per candidate attempt), tasks, and workflow checkpoints.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RUNS = process.env.WORKTRIAL_RUNS || path.join(ROOT, 'runs');
const dir = (name) => { const d = path.join(RUNS, name); mkdirSync(d, { recursive: true }); return d; };
const okId = (id) => /^[\w-]{1,60}$/.test(String(id));
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
// Write to a temporary file first, so a crash in the middle never leaves half a file behind.
const write = (p, v) => { writeFileSync(`${p}.tmp`, JSON.stringify(v, null, 2)); renameSync(`${p}.tmp`, p); };

const sessionFile = (id) => path.join(dir('sessions'), `${id}.json`);
export const loadSession = (id) => (okId(id) && existsSync(sessionFile(id)) ? read(sessionFile(id)) : null);
export const saveSession = (s) => write(sessionFile(s.id), s);
export const listSessions = () => readdirSync(dir('sessions')).filter((f) => f.endsWith('.json')).map((f) => read(path.join(dir('sessions'), f)));
// Change one session safely: read the latest copy, apply the change, write it back.
export function updateSession(id, change) { const s = loadSession(id); if (!s) throw new Error(`No session ${id}`); const next = change(s) || s; saveSession(next); return next; }

const checkpointFile = (id) => path.join(dir('checkpoints'), `${id}.json`);
export const loadCheckpoint = (id) => (existsSync(checkpointFile(id)) ? read(checkpointFile(id)) : null);
export const saveCheckpoint = (id, c) => write(checkpointFile(id), c);
export const clearCheckpoint = (id) => rmSync(checkpointFile(id), { force: true });

// Tasks: the sample task shipped in data/, plus any written while the app runs.
const taskFile = (id) => path.join(dir('tasks'), `${id}.json`);
// A stored task is the task itself (title, brief, materials, planted_errors, rubric) plus: id, status
// ('writing' | 'ready' | 'failed'), source ({ brief, role } it was written from) and baseline (the AI's attempt).
export function loadTask(id = 'sample') {
  if (id === 'sample') {
    const b = path.join(ROOT, 'data', 'baseline.json');
    return { id: 'sample', status: 'ready', ...read(path.join(ROOT, process.env.WORKTRIAL_TASK || 'data/task.json')), baseline: existsSync(b) ? read(b) : null, corrections: correctionsFor('sample') };
  }
  return okId(id) && existsSync(taskFile(id)) ? { ...read(taskFile(id)), corrections: correctionsFor(id) } : null;
}
export const saveTask = ({ corrections, ...t }) => write(taskFile(t.id), t);
export function updateTask(id, change) { const t = loadTask(id); if (!t) throw new Error(`No task ${id}`); const next = change(t) || t; saveTask(next); return next; }
export const listTasks = () => [loadTask('sample'), ...readdirSync(dir('tasks')).filter((f) => f.endsWith('.json')).map((f) => read(path.join(dir('tasks'), f)))];

// Conversations at the recruiter's desk.
const threadFile = (id) => path.join(dir('threads'), `${id}.json`);
export const loadThread = (id) => (okId(id) && existsSync(threadFile(id)) ? read(threadFile(id)) : null);
export const saveThread = (t) => write(threadFile(t.id), t);
export const listThreads = () => readdirSync(dir('threads')).filter((f) => f.endsWith('.json')).map((f) => read(path.join(dir('threads'), f)));

// Corrections a recruiter made to the scorer. Each one becomes a lesson: it is shown in the scorer's
// record, and it is handed to the scorer whenever it scores that task again.
const lessonsFile = () => path.join(dir('school'), 'corrections.json');
export const loadLessons = () => (existsSync(lessonsFile()) ? read(lessonsFile()) : []);
export function addLesson(lesson) { const all = loadLessons(); const next = { id: `C${String(all.length + 1).padStart(2, '0')}`, at: new Date().toISOString(), ...lesson }; write(lessonsFile(), [...all, next]); return next; }
const correctionsFor = (taskId) => loadLessons().filter((l) => l.task_id === taskId).map((l) => ({ id: l.id, line_id: l.line_id, note: l.rule }));
export function updateLesson(id, change) { const all = loadLessons(); const l = all.find((x) => x.id === id); if (l) { change(l); write(lessonsFile(), all); } return l; }

// A fresh copy of the repository has no reports yet. So that the desk is not empty before anyone has
// a key, the 13 fictional test submissions ship with the reports from one real run, each waiting at
// "recruiter decides" with its workflow checkpoint. They are copied in only when there are no
// sessions at all; `npm run testset -- --agent` replaces them with a run of your own.
export function seedDemo() {
  if (readdirSync(dir('sessions')).some((f) => f.endsWith('.json'))) return 0;
  const from = path.join(ROOT, 'data', 'demo');
  let n = 0;
  for (const kind of ['sessions', 'checkpoints']) {
    const src = path.join(from, kind);
    if (!existsSync(src)) continue;
    for (const f of readdirSync(src).filter((x) => x.endsWith('.json'))) { writeFileSync(path.join(dir(kind), f), readFileSync(path.join(src, f))); if (kind === 'sessions') n++; }
  }
  return n;
}
