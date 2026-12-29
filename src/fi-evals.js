#!/usr/bin/env node
// Independent check of the agent's own claims, run on Future AGI.   npm run evals [label]
//
// The app already proves that every quote exists. What code cannot prove is that the scorer's
// *reason* is fair to the answer, or that a process observation follows from the log. Here a
// second, independent evaluator (Future AGI) judges exactly that, for every scored line of every
// report produced by `npm run testset`:
//   - groundedness       is each scoring reason supported by the answer it is about?
//   - context_adherence  does each process observation stay within what the activity log shows?
// Results go to data/evals/<label>.json so two runs can be compared.
// A label always describes the reports that are in runs/sessions right now: do not rerun an old
// label after the reports have changed, or its rows will be replaced by judgements of the new reports.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

try { process.loadEnvFile('.env'); } catch { /* handled below */ }
const { hasKeys, getEvaluator, EVAL_MODEL } = await import('./futureagi.js');
const { clock } = await import('./process.js');

const label = process.argv[2] || 'latest';
if (!hasKeys()) { console.error('Set FI_API_KEY and FI_SECRET_KEY in .env first.'); process.exit(1); }

const task = JSON.parse(readFileSync('data/task.json', 'utf8'));
const guide = new Map(task.rubric.map((r) => [r.id, r]));
const files = readdirSync('runs/sessions').filter((f) => f.startsWith('test-')).sort();
if (!files.length) { console.error('No test reports found. Run `npm run testset` first.'); process.exit(1); }

const rows = [];
for (const f of files) {
  const s = JSON.parse(readFileSync(`runs/sessions/${f}`, 'utf8')), r = s.report;
  for (const l of r.result.lines) {
    if (l.status !== 'scored') continue;
    const g = guide.get(l.id);
    rows.push({ eval: 'groundedness', submission: s.id, kind: s.kind, ref: l.id, points: l.points,
      input: `Scoring line: ${g.title}. A strong answer: ${g.good_looks_like}`,
      output: `${l.level} (${l.points} of 100). ${l.reason}`,
      context: `THE CANDIDATE'S ANSWER:\n${r.blinded_answer}\n\nWHAT THE CANDIDATE WAS GIVEN:\n${task.brief}\n${task.materials.map((m) => `${m.id} ${m.title}\n${m.content}`).join('\n\n')}\n\nKNOWN TO THE SCORER: ${task.planted_errors.map((e) => `in ${e.material_id}, "${e.wrong_text}" is a planted error and should be "${e.right_text}"`).join('; ')}.\nFIGURE CHECK (run before scoring): ${r.figures.map((f) => `${f.figure} = ${f.verdict} (${f.note})`).join('; ') || 'every figure in the answer is in the materials'}.` });
  }
  const log = `Activity log:\n${r.process.timeline.map((e) => `${e.eid} [${clock(e.t)}] ${e.text}`).join('\n')}\n\nCounts: ${Object.entries(r.process.counts).map(([k, v]) => `${k}=${v ?? 'none'}`).join(', ')}\n\nQuestions to the assistant:\n${(s.chat || []).map((c) => `turn ${c.turn} [${clock(c.t)}] ${c.q}`).join('\n') || '(none)'}`;
  for (const [i, o] of r.process.observations.entries()) rows.push({ eval: 'context_adherence', submission: s.id, kind: s.kind, ref: `obs${i + 1}`, output: o.text, context: log });
}

// The service has an hourly limit. Rows already judged under this label are kept, so a second run
// only asks for the ones that did not complete (as long as the report they judge has not changed).
const done0 = new Map();
if (existsSync(`data/evals/${label}.json`)) {
  for (const r of JSON.parse(readFileSync(`data/evals/${label}.json`, 'utf8')).rows) if (r.result !== 'incomplete' && r.result !== 'error') done0.set(`${r.submission}|${r.ref}|${r.output}`, r);
}
const ev = await getEvaluator();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(row) {
  const kept = done0.get(`${row.submission}|${row.ref}|${row.output}`);
  if (kept) return { ...row, result: kept.result, eval_id: kept.eval_id };
  const inputs = row.eval === 'groundedness' ? { input: [row.input], output: [row.output], context: [row.context] } : { output: [row.output], context: [row.context] };
  let last = '';
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await ev.evaluate(row.eval, inputs, { modelName: EVAL_MODEL });
      const out = res.eval_results?.[0]?.output;
      if (res.status === 'completed' && out != null) return { ...row, result: out, eval_id: res.eval_results[0].eval_id };
      last = `${res.status} ${res.reasonCode ?? ''} ${res.eval_results?.[0]?.reason ?? ''}`.trim();
    } catch (e) { last = String(e?.message || e).slice(0, 160); }
    await sleep(1500 * attempt);   // the service asks callers to slow down now and then
  }
  return { ...row, result: 'incomplete', error: last };
}
const out = new Array(rows.length); let next = 0, done = 0;
console.log(`Running ${rows.length} Future AGI evals (${EVAL_MODEL}) on ${files.length} reports${done0.size ? `; ${done0.size} already judged in an earlier run` : ''}...`);
await Promise.all(Array.from({ length: 3 }, async () => { while (next < rows.length) { const i = next++; out[i] = await run(rows[i]); if (++done % 20 === 0) console.log(`  ${done}/${rows.length}`); } }));

const g = out.filter((r) => r.eval === 'groundedness'), c = out.filter((r) => r.eval === 'context_adherence');
const judged = (xs) => xs.filter((r) => r.result !== 'error' && r.result !== 'incomplete');
const gPass = g.filter((r) => r.result === 'Passed').length;
const cScores = judged(c).map((r) => Number(r.result)).filter(Number.isFinite);
const cLow = c.filter((r) => Number(r.result) < 0.5);
const summary = {
  label, at: new Date().toISOString(), model: EVAL_MODEL, reports: files.length,
  groundedness: { rows: g.length, judged: judged(g).length, passed: gPass, pass_rate: judged(g).length ? Math.round((gPass / judged(g).length) * 100) : null },
  context_adherence: { rows: c.length, judged: cScores.length, mean: cScores.length ? Math.round((cScores.reduce((a, b) => a + b, 0) / cScores.length) * 100) / 100 : null, below_half: cLow.length },
};
mkdirSync('data/evals', { recursive: true });
writeFileSync(`data/evals/${label}.json`, JSON.stringify({ summary, rows: out.map(({ context, ...r }) => r) }, null, 2));

console.log(`\nScoring reasons grounded in the answer (groundedness): ${gPass} of ${judged(g).length} passed (${summary.groundedness.pass_rate}%)`);
for (const r of g.filter((x) => x.result === 'Failed')) console.log(`  FAILED  ${r.submission} ${r.ref} (${r.kind}): ${r.output.slice(0, 170)}`);
console.log(`\nProcess observations within the log (context_adherence): mean ${summary.context_adherence.mean} over ${cScores.length}; ${cLow.length} below 0.5`);
for (const r of cLow) console.log(`  LOW ${r.result}  ${r.submission} ${r.ref} (${r.kind}): ${r.output.slice(0, 170)}`);
const broken = out.filter((r) => r.result === 'error' || r.result === 'incomplete');
if (broken.length) console.log(`\n${broken.length} evals did not complete${broken[0].error ? ` (first error: ${broken[0].error})` : ''}.`);
console.log(`\nSaved data/evals/${label}.json`);
