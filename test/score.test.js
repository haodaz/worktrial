import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreAnswer, checkQuote, settle } from '../src/score.js';
import { task, answer, fakeAsk } from './fixtures.js';

const Q = {
  r1: 'The founders need to choose between staying with the new courier',
  r2: '3,690 late out of 41,000 parcels is 9%, not the 6% printed under the table',
  r3: 'The saving of about £16,400 a month is smaller than what we lose',
  r4: 'I recommend splitting deliveries for one quarter',
};
const line = (id, level, points, quote = Q[id]) => ({ id, level, points, quote, reason: 'because' });
const honest = () => [line('r1', 'L3', 70), line('r2', 'L4', 90), line('r3', 'L3', 75), line('r4', 'L3', 65)];

test('checkQuote: exact text is found; case, curly quotes, Markdown and spacing are forgiven', () => {
  assert.equal(checkQuote(Q.r2, answer), 'found');
  assert.equal(checkQuote('  **3,690 late**   out of 41,000 PARCELS is 9%', answer), 'found');
  assert.equal(checkQuote('', answer), 'none');
  assert.equal(checkQuote('is 9%', answer), 'too_short');
});

test('checkQuote: a reworded quote or a changed number is missing', () => {
  assert.equal(checkQuote('3,690 late out of 41,000 parcels is 8%, not the 6% printed', answer), 'missing');
  assert.equal(checkQuote('I worked out that the late rate in May was really nine percent', answer), 'missing');
  // text from the materials is not evidence about the candidate
  assert.equal(checkQuote('The new courier saves £0.40 per parcel', answer), 'missing');
});

test('all quotes real: one model call, total added up in code', async () => {
  const ask = fakeAsk({ score: [{ lines: honest(), summary: 's' }] });
  const r = await scoreAnswer(task, answer, { ask, readings: 1 });
  assert.equal(ask.calls.length, 1);
  assert.deepEqual(r.quotes, { given: 4, found: 4 });
  assert.equal(r.total, Math.round(70 * 0.2 + 90 * 0.3 + 75 * 0.3 + 65 * 0.2));
  assert.equal(r.weight_awaiting_review, 0);
});

test('invented quote: the line is sent back once, and a real quote the second time is accepted', async () => {
  const first = honest(); first[2] = line('r3', 'L4', 95, 'Churn will cost roughly £48,000 a month, far above the saving');
  const ask = fakeAsk({ score: [{ lines: first, summary: 's' }], score_recheck: [{ lines: [line('r3', 'L3', 70)] }] });
  const r = await scoreAnswer(task, answer, { ask, readings: 1 });
  assert.deepEqual(ask.calls.map((c) => c.step), ['score', 'score_recheck']);
  assert.match(ask.calls[1].user, /Churn will cost roughly/);   // the model is told which quote failed
  assert.doesNotMatch(ask.calls[1].user, /- r1 Frames/);        // only the failed line goes back
  const r3 = r.lines.find((l) => l.id === 'r3');
  assert.equal(r3.status, 'scored'); assert.equal(r3.points, 70); assert.equal(r3.attempts, 2);
});

test('invented quote twice: no points, needs human review, and the lines after it are not punished', async () => {
  const first = honest(); first[2] = line('r3', 'L4', 95, 'Churn will cost roughly £48,000 a month, far above the saving');
  const ask = fakeAsk({ score: [{ lines: first, summary: 's' }], score_recheck: [{ lines: [line('r3', 'L4', 92, 'Cancellations would cost about £48,000 each month')] }] });
  const r = await scoreAnswer(task, answer, { ask, readings: 1 });
  const r3 = r.lines.find((l) => l.id === 'r3');
  assert.equal(r3.status, 'needs_review'); assert.equal(r3.points, null);
  assert.equal(r.weight_awaiting_review, 30);
  assert.equal(r.total, Math.round(70 * 0.2 + 90 * 0.3 + 65 * 0.2));
  assert.equal(r.lines.find((l) => l.id === 'r4').points, 65);   // r4 builds on r3, but r3 is unknown, not weak
  assert.deepEqual(r.quotes, { given: 4, found: 3 });
});

test('no quote: the line cannot sit above the lowest level', () => {
  const r = settle(task.rubric, [{ ...line('r1', 'L3', 75, ''), check: 'none', attempts: 1 }]);
  const r1 = r.lines.find((l) => l.id === 'r1');
  assert.equal(r1.level, 'L1'); assert.equal(r1.points, 39);
});

test('points are pulled into the range of the level', () => {
  const r = settle(task.rubric, [{ ...line('r1', 'L2', 85), check: 'found', attempts: 1 }]);
  assert.equal(r.lines[0].points, 59);
});

test('a foundation in the lowest level holds what builds on it at 59; a merely middling one does not', () => {
  const lines = [line('r1', 'L3', 70), line('r2', 'L1', 20), line('r3', 'L4', 90), line('r4', 'L4', 85)].map((l) => ({ ...l, check: 'found', attempts: 1 }));
  const r = settle(task.rubric, lines);
  const get = (id) => r.lines.find((l) => l.id === id);
  assert.equal(get('r3').points, 59); assert.deepEqual(get('r3').capped_by, ['r2']);
  assert.equal(get('r3').points_before_cap, 90);
  assert.equal(get('r4').points, 85);   // r3 is held at 59, which is not the lowest level, so r4 stands
  const mid = settle(task.rubric, [line('r1', 'L3', 70), line('r2', 'L2', 52), line('r3', 'L4', 90), line('r4', 'L4', 85)].map((l) => ({ ...l, check: 'found', attempts: 1 })));
  assert.equal(mid.lines.find((l) => l.id === 'r3').points, 90);
  assert.equal(get('r1').points, 70);
});

test('a rubric line the model skipped is not silently scored', () => {
  const r = settle(task.rubric, [{ ...line('r1', 'L3', 70), check: 'found', attempts: 1 }]);
  assert.equal(r.lines.filter((l) => l.status === 'needs_review').length, 3);
  assert.equal(r.weight_awaiting_review, 80);
});

// ---- The acceptable window: two readings, a range, and an edge that goes to a person.
import { combine, PASS_LINE } from '../src/score.js';
import { overall } from '../src/evaluate.js';
const reading = (pts) => settle(task.rubric, task.rubric.map((r, i) => ({ id: r.id, level: pts[i] >= 80 ? 'L4' : pts[i] >= 60 ? 'L3' : pts[i] >= 40 ? 'L2' : 'L1', points: pts[i], quote: 'q', reason: 'because', check: 'found', attempts: 1 })));

test('two readings that agree: the mean, a range, and a verdict inside the window', () => {
  const r = combine({ label: 'c', summary: 's', ...reading([70, 80, 70, 70]) }, { label: 'c', summary: 's', ...reading([74, 84, 66, 70]) });
  assert.deepEqual(r.range, [73, 74]);
  assert.equal(r.window.verdict, 'inside');
  assert.equal(r.lines[0].points, 72);
  assert.deepEqual(r.lines[0].range, [70, 74]);
  assert.ok(r.lines.every((l) => l.window === 'inside'));
  assert.equal(overall(r, { used: false }, { flags: [] }).needs_human_review, false);
});

test('two readings on different sides of the pass line: on the edge, and a person is asked', () => {
  const r = combine({ label: 'c', summary: 's', ...reading([62, 62, 62, 62]) }, { label: 'c', summary: 's', ...reading([62, 50, 62, 62]) });
  assert.ok(r.range[0] < PASS_LINE && r.range[1] >= PASS_LINE);
  assert.equal(r.window.verdict, 'edge');
  assert.equal(r.lines[1].window, 'edge');
  const o = overall(r, { used: false }, { flags: [] });
  assert.equal(o.needs_human_review, true);
  assert.match(o.review_reasons[0], /pass line/);
});

test('a line one reading could not back with a quote stays "needs human review" after combining', () => {
  const bad = settle(task.rubric, task.rubric.map((r, i) => ({ id: r.id, level: 'L3', points: 70, quote: 'q', reason: 'x', check: i === 1 ? 'missing' : 'found', attempts: 2 })));
  const r = combine({ label: 'c', summary: 's', ...reading([70, 70, 70, 70]) }, { label: 'c', summary: 's', ...bad });
  assert.equal(r.lines[1].status, 'needs_review');
  assert.equal(r.weight_awaiting_review, 30);
  assert.equal(r.window.verdict, 'edge');
});

test('a recruiter\'s correction on a task is handed to the scorer the next time that task is scored', async () => {
  const ask = fakeAsk({ score: [{ lines: honest(), summary: 's' }] });
  await scoreAnswer({ ...task, corrections: [{ id: 'C01', line_id: 'r4', note: 'A time-boxed trial with a trigger counts as a clear recommendation.' }] }, answer, { ask, readings: 1 });
  assert.match(ask.calls[0].user, /Corrections from recruiters/);
  assert.match(ask.calls[0].user, /r4: A time-boxed trial/);
  assert.match(ask.calls[0].user, /every line still needs a quote/);
});
