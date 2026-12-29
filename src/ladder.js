#!/usr/bin/env node
// The cut test: a check on the scorer that needs no human judge.
//
// Nobody here can say whether an answer "deserves" 74. But some things are true by construction:
// if the passage that earned a line its points is cut out of the answer, that line must fall, and no
// unrelated line may rise. And where a line rests on a mandatory step of a professional standard,
// an answer with that step cut out must land outside the acceptable window.
//
// Code does the cutting (the paragraph holding the scorer's own checked quote), so the right outcome
// is known before any model is asked. The same cuts are scored by the model alone and by the model
// inside the safeguards: same model, before and after.
//
//   npm run ladder      (after npm run testset)   -> data/school/ladder.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { PASS_LINE } from './score.js';
import { contains } from './text.js';

try { process.loadEnvFile('.env'); } catch { /* the model call will say so */ }
const { explain } = await import('./llm.js');
const { scoreAnswer } = await import('./score.js');
const { bareScore } = await import('./bare.js');
const { span, setTraceFile } = await import('./trace.js');
const { startTracing, stopTracing } = await import('./futureagi.js');
setTraceFile('runs/trace.jsonl');

// npm run ladder -- plant-ai   runs only the named answers (traced, printed, not saved)
const only = process.argv.slice(2);

const DROP = 10;   // points a line must lose when its evidence is cut
const RISE = 5;    // points an unrelated line may gain before it counts as a fault
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

// What to cut from: honest fictional answers to the sample task, and an AI's answer to a task whose
// scoring lines cite a safety standard.
const sample = read('data/task.json');
const plant = read('data/school/plant-task.json');
const subjects = [
  ...['01', '02', '11'].map((id) => {
    const f = `runs/sessions/test-${id}.json`;
    if (!existsSync(f)) throw new Error(`No report for ${id}. Run "npm run testset" first.`);
    const r = read(f).report;
    return { key: `sample-${id}`, task: sample, answer: r.blinded_answer, figures: r.figures, original: r.result };
  }),
  { key: 'plant-ai', task: plant, answer: plant.answer, figures: [], original: null },
].filter((s) => !only.length || only.includes(s.key));

const paragraphs = (text) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
async function pool(items, size, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}
const pts = (result) => Object.fromEntries(result.lines.map((l) => [l.id, l.points ?? 0]));

// One scorer's verdict on one cut, by arithmetic.
function judge(before, after, target, touched, mandatory) {
  const drop = before[target] - after[target];
  const risers = Object.keys(before).filter((id) => !touched.includes(id) && after[id] - before[id] > RISE);
  return { before: before[target], after: after[target], drop, fell: drop >= DROP, nothing_else_rose: risers.length === 0, risers,
    ...(mandatory ? { outside_window: after[target] < PASS_LINE } : {}) };
}

try {
  if (await startTracing()) console.log('Tracing to Future AGI is on.');
  const cuts = [];
  for (const s of subjects) {
    console.log(`\n${s.key}: reading the whole answer first...`);
    const [original, alone] = await Promise.all([s.original || scoreAnswer(s.task, s.answer, { figures: s.figures }), bareScore(s.task, { answer: s.answer })]);
    const paras = paragraphs(s.answer);
    const basis = Object.fromEntries(s.task.rubric.map((r) => [r.id, r.basis || null]));
    const targets = original.lines.filter((l) => l.status === 'scored' && l.quote && l.points >= PASS_LINE).map((l) => ({ line: l, at: paras.findIndex((p) => contains(p, l.quote)) })).filter((t) => t.at >= 0);
    const done = await pool(targets, 3, ({ line, at }) => span('cut_test', { kind: 'run', subject: s.key, line: line.id, cut: line.title }, async (rec) => {
      const cut = paras.filter((_, i) => i !== at).join('\n\n');
      // lines whose own evidence sat in the same paragraph, or that build on the target, may fall too
      const touched = original.lines.filter((l) => (l.quote && contains(paras[at], l.quote)) || (l.depends_on || []).includes(line.id)).map((l) => l.id);
      const [eq, br] = await Promise.all([scoreAnswer(s.task, cut, { figures: s.figures.filter((f) => contains(cut, f.figure)) }), bareScore(s.task, { answer: cut })]);
      const b = basis[line.id];
      const row = { subject: s.key, task: s.task.title, line: line.id, title: line.title, basis: b ? `${b.id} ${b.clause}` : null, cut_words: paras[at].split(/\s+/).length,
        equipped: judge(pts(original), pts(eq), line.id, touched, Boolean(b)), alone: judge(pts(alone), pts(br), line.id, touched, Boolean(b)) };
      process.stdout.write(`  cut ${line.id} ${line.title}: equipped ${row.equipped.before} -> ${row.equipped.after}, alone ${row.alone.before} -> ${row.alone.after}\n`);
      rec.equipped = `${row.equipped.before} -> ${row.equipped.after}`; rec.alone = `${row.alone.before} -> ${row.alone.after}`; rec.line_fell = row.equipped.fell;
      return row;
    }));
    cuts.push(...done);
  }
  const tally = (who) => {
    const m = cuts.filter((c) => c.basis);
    return { cuts: cuts.length, fell: cuts.filter((c) => c[who].fell).length, nothing_else_rose: cuts.filter((c) => c[who].nothing_else_rose).length,
      mandatory: m.length, mandatory_outside: m.filter((c) => c[who].outside_window).length };
  };
  const out = { at: new Date().toISOString(), model: process.env.WORKTRIAL_MODEL || 'claude-opus-5-5', drop_required: DROP, rise_allowed: RISE, pass_line: PASS_LINE, alone: tally('alone'), equipped: tally('equipped'), cuts };
  if (!only.length) writeFileSync('data/school/ladder.json', `${JSON.stringify(out, null, 2)}\n`);
  for (const who of ['alone', 'equipped']) { const t = out[who]; console.log(`\n${who}: line fell in ${t.fell} of ${t.cuts} cuts; nothing unrelated rose in ${t.nothing_else_rose} of ${t.cuts}; mandatory step cut -> outside the window in ${t.mandatory_outside} of ${t.mandatory}`); }
} catch (e) {
  console.error(`\nStopped: ${explain(e)}`);
  process.exitCode = 1;
} finally {
  await stopTracing();
}
