#!/usr/bin/env node
// Command line.
//   node src/cli.js task  [brief.json]             write a task to runs/task.json
//   node src/cli.js score <task.json> <answer.md>  score one answer
//   node src/cli.js demo  [brief.json]             task -> AI baseline -> scored, in one go
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { setTraceFile, span } from './trace.js';

try { process.loadEnvFile('.env'); } catch { /* no .env yet: the model call will say so */ }
const { makeTask } = await import('./task.js');
const { scoreAnswer } = await import('./score.js');
const { runBaseline } = await import('./baseline.js');
const { explain } = await import('./llm.js');
const { startTracing, stopTracing } = await import('./futureagi.js');

const [cmd, a, b] = process.argv.slice(2);
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const save = (p, v) => { mkdirSync('runs', { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2)); console.log(`  saved ${p}`); };

function printResult(r) {
  console.log(`\n${r.label}: ${r.total} / ${r.out_of}${r.weight_awaiting_review ? `   (${r.weight_awaiting_review} points of weight await human review)` : ''}`);
  console.log(`Quotes checked against the answer: ${r.quotes.found} of ${r.quotes.given} found word for word`);
  for (const l of r.lines) {
    const head = l.status === 'scored' ? `${String(l.points).padStart(3)}  ${l.level}` : '  -  REVIEW';
    console.log(`\n  ${l.id}  ${head}  ${l.title} (weight ${l.weight})`);
    if (l.quote) console.log(`      ${l.quote_check === 'found' ? 'quote, checked' : 'quote NOT FOUND'}: "${l.quote}"`);
    console.log(`      why: ${l.reason}`);
    for (const n of l.notes) console.log(`      note: ${n}`);
  }
  console.log(`\n  ${r.summary}`);
}

try {
  setTraceFile('runs/trace.jsonl');
  if (await startTracing()) console.log('Tracing to Future AGI is on.');
  if (cmd === 'task') {
    const task = await makeTask(readJson(a || 'data/briefs/coffee-operations.json'));
    console.log(`Task: ${task.title}\n  ${task.materials.length} materials, ${task.planted_errors.length} planted wrong number(s), ${task.rubric.length} rubric lines`);
    save('runs/task.json', task);
  } else if (cmd === 'score') {
    if (!a || !b) throw new Error('Usage: node src/cli.js score <task.json> <answer.md>');
    const result = await scoreAnswer(readJson(a), readFileSync(b, 'utf8'));
    printResult(result);
    save('runs/result.json', result);
  } else if (cmd === 'demo') await span('run.demo', { kind: 'run' }, async () => {
    console.log('1/2  Writing the task...');
    const task = await makeTask(readJson(a || 'data/briefs/coffee-operations.json'));
    console.log(`     ${task.title}`);
    for (const e of task.planted_errors) console.log(`     planted in ${e.material_id}: "${e.wrong_text}" (should be "${e.right_text}")`);
    save('runs/task.json', task);
    console.log('2/2  The AI does the task, then it is scored and every quote is checked...');
    const base = await runBaseline(task);
    printResult(base.result);
    save('runs/baseline.json', base);
    console.log('\nTrace of every step: runs/trace.jsonl');
  });
  else if (cmd === 'baseline') await span('run.baseline', { kind: 'run' }, async () => {
    // The AI sits the sample task cold and briefed; both are scored by the same guide and checks.
    const base = await runBaseline(readJson(a || 'data/task.json'));
    console.log(`cold ${base.result.total} (readings ${base.result.window.readings.join(', ')})${base.briefed ? `, briefed ${base.briefed.result.total} (readings ${base.briefed.result.window.readings.join(', ')})` : ''}`);
    save(b || 'data/baseline.json', base);
  });
  else {
    console.log('Commands: task [brief.json] | score <task.json> <answer.md> | demo [brief.json] | baseline [task.json] [out.json]');
  }
} catch (e) {
  console.error(`\nStopped: ${explain(e)}`);
  process.exitCode = 1;
} finally {
  await stopTracing();
}
