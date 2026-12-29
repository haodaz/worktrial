import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.WORKTRIAL_RUNS = mkdtempSync(path.join(tmpdir(), 'worktrial-'));   // keep test runs out of runs/
const { saveSession, loadSession, loadCheckpoint } = await import('../src/store.js');
const { runEvaluation, setAgentOptions, unfinished } = await import('../src/agent.js');
const { fakeAsk } = await import('./fixtures.js');

const sub = (id) => JSON.parse(readFileSync(`data/testset/${readdirSync('data/testset').find((f) => f.startsWith(id))}`, 'utf8'));
const lines = () => ({ lines: ['r1', 'r2', 'r3', 'r4', 'r5'].map((id) => ({ id, level: 'L1', points: 10, quote: '', reason: 'nothing supports it' })), summary: 's' });
const process_ = () => ({ phases: [], observations: [], summary: 's' });

test('the workflow stops when a step fails, and a second start carries on without repeating finished steps', async () => {
  saveSession({ ...sub('02'), id: 'a1', status: 'scoring' });
  const script = { figures: [{ figures: [] }], score: [], process: [process_()] };   // nothing scripted for "score": it will fail
  const ask = fakeAsk(script);
  setAgentOptions({ ask, readings: 1, protect: async () => null });

  assert.equal(await runEvaluation('a1'), 'failed');
  assert.deepEqual(ask.calls.map((c) => c.step), ['figures', 'score']);
  assert.ok(loadCheckpoint('a1'), 'a checkpoint was written');
  assert.equal(loadSession('a1').status, 'failed');
  assert.deepEqual(unfinished(), ['a1']);

  script.score.push(lines());
  assert.equal(await runEvaluation('a1'), 'waiting');
  // figures was not asked again; score was retried once; then process ran
  assert.deepEqual(ask.calls.map((c) => c.step), ['figures', 'score', 'score', 'process']);
  const s = loadSession('a1');
  assert.equal(s.status, 'awaiting_decision');
  assert.equal(s.report.result.lines.length, 5);
  assert.equal(s.report.ai_use.used, false);
});

test('nothing is final until the recruiter decides; the decision closes the run', async () => {
  assert.equal(loadSession('a1').decision, undefined);
  assert.equal(await runEvaluation('a1'), 'waiting');   // starting it again without a decision changes nothing
  assert.equal(loadSession('a1').status, 'awaiting_decision');
  assert.equal(await runEvaluation('a1', { decision: { choice: 'advance', note: 'Strong on the numbers: invite.' } }), 'succeeded');
  const s = loadSession('a1');
  assert.equal(s.status, 'done');
  assert.deepEqual([s.decision.choice, s.decision.note], ['advance', 'Strong on the numbers: invite.']);
  assert.equal(loadCheckpoint('a1'), null);
});

test('the same work under another name gets the same report without being scored again', async () => {
  const ask = fakeAsk({ figures: [{ figures: [] }], score: [lines()], process: [process_()], ai_use: [{ lines: ['a1', 'a2', 'a3', 'a4'].map((id) => ({ id, level: 'L1', points: 5, quote: '', reason: 'r' })), summary: 's' }] });
  setAgentOptions({ ask, readings: 1, protect: async () => null });
  saveSession({ ...sub('11'), id: 't11', status: 'scoring' });
  saveSession({ ...sub('12'), id: 't12', status: 'scoring' });
  assert.equal(await runEvaluation('t11'), 'waiting');
  const calls = ask.calls.length;
  assert.equal(await runEvaluation('t12'), 'waiting');
  assert.equal(ask.calls.length, calls, 'no model call for the twin');
  const a = loadSession('t11').report, b = loadSession('t12').report;
  assert.equal(b.same_work_as, 't11');
  assert.equal(a.overall.score, b.overall.score);
  assert.notDeepEqual(a.removed, undefined);
});
