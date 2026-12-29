import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.WORKTRIAL_RUNS = mkdtempSync(path.join(tmpdir(), 'worktrial-desk-'));
const { saveSession, loadThread, loadSession } = await import('../src/store.js');
const { chat, checkReferences, settleCard } = await import('../src/desk.js');

const sub = (id) => JSON.parse(readFileSync(`data/testset/${readdirSync('data/testset').find((f) => f.startsWith(id))}`, 'utf8'));
const report = { overall: { score: 70, needs_human_review: false, review_reasons: [], made_of: '100% answer (70)' }, result: { total: 70, lines: [], summary: '', quotes: { found: 0, given: 0 } }, ai_use: { used: false }, figures: [], process: { flags: [], summary: '' }, removed: { profile_fields_never_sent: [] } };
saveSession({ ...sub('01'), id: 'x1', status: 'awaiting_decision', report });

// A stand-in for the model: it calls the tools the test tells it to, then says the scripted words.
const scripted = (calls, text) => async ({ messages, run }) => {
  const results = [];
  for (const [name, input] of calls) { try { results.push(await run(name, input)); } catch (e) { results.push({ error: e.message }); } }
  scripted.last = results;
  return { text, messages: [...messages, { role: 'assistant', content: text }] };
};

test('references to things that do not exist are removed from what the agent says', () => {
  const out = checkReferences('See [[s:x1]] and [[s:nobody-9]], task [[t:sample]], rule [[r:US-TITLE-VII]] and [[r:MADE-UP-ACT]].');
  assert.equal(out.removed, 2);
  assert.deepEqual(out.refs.map((r) => `${r.kind}:${r.id}`), ['s:x1', 't:sample', 'r:US-TITLE-VII']);
  assert.doesNotMatch(out.text, /nobody-9|MADE-UP-ACT/);
});

test('the agent can open things on screen, but only things that exist', async () => {
  const turn = await chat(null, 'show me', { converse: scripted([['show', { kind: 'report', id: 'x1' }], ['show', { kind: 'report', id: 'ghost' }]], 'Opened [[s:x1]].') });
  assert.deepEqual(turn.panels, [{ kind: 'report', id: 'x1' }]);
  assert.match(scripted.last[1].error, /no report/i);
});

test('a decision is only ever a card: nothing is recorded until the recruiter confirms', async () => {
  const turn = await chat(null, 'advance them', { converse: scripted([['propose', { action: 'decision', submission_id: 'x1', choice: 'advance', note: 'strong' }]], 'I have put up a card.') });
  assert.equal(turn.cards.length, 1);
  assert.equal(turn.cards[0].status, 'waiting');
  assert.equal(loadSession('x1').decision, undefined);
  assert.equal(loadSession('x1').status, 'awaiting_decision');
  const card = settleCard(turn.thread, turn.cards[0].id, false);
  assert.equal(card.status, 'dismissed');
  assert.throws(() => settleCard(turn.thread, turn.cards[0].id, true), /already answered/);
  assert.equal(loadThread(turn.thread).turns[0].cards[0].status, 'dismissed');
});

test('the agent cannot propose a decision for a submission that is not waiting, or a task without a brief', async () => {
  saveSession({ ...sub('02'), id: 'x2', status: 'done', report, decision: { choice: 'decline' } });
  const turn = await chat(null, 'x', { converse: scripted([['propose', { action: 'decision', submission_id: 'x2', choice: 'advance' }], ['propose', { action: 'new_task', role: 'Analyst', brief: 'too short' }]], 'Could not.') });
  assert.equal(turn.cards.length, 0);
  assert.match(scripted.last[0].error, /not waiting/);
  assert.match(scripted.last[1].error, /brief/);
});
