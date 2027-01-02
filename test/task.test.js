import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { checkTask, fixWeights, makeTask, candidateView } from '../src/task.js';
import { task, fakeAsk } from './fixtures.js';

const clone = (x) => structuredClone(x);

test('a well-formed task passes the checks', () => {
  assert.deepEqual(checkTask(task), []);
});

test('a planted error that is not really in the material is rejected', () => {
  const t = clone(task); t.planted_errors[0].wrong_text = 'Late rate in May: 5% of parcels';
  assert.match(checkTask(t).join(' '), /does not appear word for word in m1/);
});

test('a task with no planted error, or an "error" that is already correct, is rejected', () => {
  const none = clone(task); none.planted_errors = [];
  assert.match(checkTask(none).join(' '), /at least one planted wrong number/);
  const same = clone(task); same.planted_errors[0].right_text = same.planted_errors[0].wrong_text;
  assert.match(checkTask(same).join(' '), /nothing is wrong there/);
});

test('the rubric must reward spotting the error and may only depend on real lines', () => {
  const t = clone(task); t.rubric[1].rewards_spotting_error = false; t.rubric[3].depends_on = ['r9'];
  const p = checkTask(t).join(' ');
  assert.match(p, /No rubric line rewards spotting/); assert.match(p, /depends on "r9"/);
});

test('weights always add up to exactly 100', () => {
  const w = fixWeights([{ weight: 3 }, { weight: 3 }, { weight: 3 }]);
  assert.equal(w.reduce((a, r) => a + r.weight, 0), 100);
});

test('makeTask: a rejected draft is sent back once with the reasons; a second failure stops the run', async () => {
  const bad = clone(task); bad.planted_errors = [];
  const ok = fakeAsk({ task: [bad], task_retry: [clone(task)] });
  const t = await makeTask({ brief: 'b', role: 'analyst' }, { ask: ok });
  assert.equal(t.title, task.title);
  assert.match(ok.calls[1].user, /rejected by an automatic check/);
  await assert.rejects(makeTask({ brief: 'b', role: 'analyst' }, { ask: fakeAsk({ task: [clone(bad)], task_retry: [clone(bad)] }) }), /failed its checks twice/);
});

test('the candidate never sees the scoring guide or the planted errors', () => {
  const v = candidateView(task);
  assert.deepEqual(Object.keys(v).sort(), ['brief', 'deliverable', 'materials', 'title']);
});

test('the reply shape can be turned into an output format for the model', () => {
  const f = zodOutputFormat(z.object({ lines: z.array(z.object({ id: z.string(), level: z.enum(['L1', 'L2']), points: z.number() })) }));
  assert.equal(f.type, 'json_schema');
});

test('a scoring guide may only cite standards and clauses that are really in the pack', async () => {
  const { checkRubric, writeRubric } = await import('../src/task.js');
  const standards = [{ id: 'US-OSHA-1910-147', code: '29 CFR 1910.147', title: 'Lockout/tagout', jurisdiction: 'US federal', status: 'in force', key_points: [{ kind: 'step', clause: '(c)(4)', point: 'Written energy control procedures.' }] }];
  const line = (id, basis_id = 'task', basis_clause = '') => ({ id, title: 't', good_looks_like: 'g', weight: 25, depends_on: [], basis_id, basis_clause });
  assert.deepEqual(checkRubric([line('r1'), line('r2', 'US-OSHA-1910-147', '(c)(4)'), line('r3'), line('r4')], standards), []);
  assert.match(checkRubric([line('r1'), line('r2', 'ISO-99999', '1.1'), line('r3'), line('r4')], standards).join(' '), /not in the pack/);
  assert.match(checkRubric([line('r1'), line('r2', 'US-OSHA-1910-147', '(z)(9)'), line('r3'), line('r4')], standards).join(' '), /not one of its listed clauses/);
  // an invented citation is sent back once with the reason, and the corrected guide is accepted
  const ask = fakeAsk({ rubric: [{ rubric: [line('r1'), line('r2', 'ISO-99999', '1.1'), line('r3'), line('r4')] }], rubric_retry: [{ rubric: [line('r1'), line('r2', 'US-OSHA-1910-147', '(c)(4)'), line('r3'), line('r4')] }] });
  const out = await writeRubric(task, { ask, standards });
  assert.match(ask.calls[1].user, /ISO-99999/);
  assert.deepEqual(out[1].basis, { id: 'US-OSHA-1910-147', clause: '(c)(4)' });
  assert.equal(out[0].basis, null);
  assert.equal(out.reduce((a, r) => a + r.weight, 0), 100);
});

// ---- The acceptable window must describe a way of working, never this task's answer.
import { checkWindow, leaks } from '../src/task.js';
test('a window entry with a number, or with words lifted from the papers, is rejected', () => {
  const papers = ['The second operator restarted the machine from the control panel while the first was inside.'];
  assert.equal(leaks('Redoes a total from the rows and says which printed figure does not match', papers), null);
  assert.match(leaks('Flags that the saving is 52,800', papers), /number/);
  assert.match(leaks('Notes that the second operator restarted the machine each time', papers), /repeats/);
  const line = { id: 'r1', inside_window: ['Checks one paper against another', 'Spots the 9% late rate'], outside_window: ['Uses the printed totals as given'] };
  assert.equal(checkWindow(line, { materials: [], planted_errors: [] }).length, 1);
  assert.match(checkWindow({ ...line, inside_window: ['Only one way'] }, null).join(' '), /at least 2/);
});
