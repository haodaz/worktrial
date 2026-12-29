// The agent, as a resumable workflow on Omega (Future AGI's agent framework).
//
// One submission goes through nine steps. After every step Omega hands us a checkpoint and we write
// it to disk. If the process is stopped at any point, the next start reads the checkpoint and carries
// on: finished steps are not repeated, and the step that was cut off runs again.
//
//   prepare -> guard -> figures -> score -> process -> ai_use -> report -> [recruiter decides] -> close
//
// The run stops and waits at "recruiter decides". Nothing is final until a person has signed it off.
// Each step is one of the functions used everywhere else in this project, wrapped as an Omega tool.
import { createOmega, defineWorkflow, toolStep, approvalStep, tool, echoModel } from '@future-agi/omega-core';
import { span } from './trace.js';
import { prepare, assemble } from './evaluate.js';
import { screen } from './guard.js';
import { checkFigures } from './figures.js';
import { scoreAnswer } from './score.js';
import { reviewProcess } from './process.js';
import { scoreAiUse } from './aiuse.js';
import { loadSession, updateSession, listSessions, loadTask, loadCheckpoint, saveCheckpoint, clearCheckpoint } from './store.js';

export const STEPS = [
  ['prepare', 'Remove identity'],
  ['guard', 'Check for text aimed at the scorer'],
  ['figures', 'Check the figures'],
  ['result', 'Score the answer, check every quote'],
  ['process', 'Review how they worked'],
  ['ai_use', 'Score work with the AI assistant'],
  ['report', 'Put the report together'],
];
export const DECISIONS = { advance: 'Advance to interview', second_look: 'Ask a colleague for a second look', decline: 'Do not advance' };

let options = {};   // tests pass a stand-in for the model here
export function setAgentOptions(o) { options = o || {}; }
let onProgress = () => {};
export function watch(fn) { onProgress = fn || (() => {}); }

// Wrap one step. It reads the session, does its work unless that work is already saved, and saves the
// result before returning, so repeating a step after a crash costs nothing and changes nothing.
function stepTool(key, work) {
  return tool({
    name: `worktrial_${key}`,
    description: STEPS.find(([k]) => k === key)[1],
    inputSchema: { id: 'string' },
    execute: async ({ id }) => {
      const s = loadSession(id);
      if (!s) throw new Error(`No session ${id}`);
      const done = s.eval?.[key] !== undefined;
      const twin = key !== 'prepare' && key !== 'report' && s.eval?.same_work_as;
      if (!done && !twin) {
        const value = await work(loadTask(s.taskId || 'sample'), s);
        updateSession(id, (cur) => { cur.eval = { ...cur.eval, [key]: value }; });
      }
      onProgress(id, key, done ? 'already done' : twin ? 'same work as another submission' : 'done');
      return { step: key, repeated: done };
    },
  });
}

const tools = {
  prepare: stepTool('prepare', (task, s) => {
    const p = prepare(task, s);
    // Identical work under another name gets the report that work already has.
    const twin = listSessions().find((o) => o.id !== s.id && o.report && !o.report.same_work_as && o.report.fingerprint === p.fingerprint && (o.taskId || 'sample') === (s.taskId || 'sample'));
    if (twin) updateSession(s.id, (cur) => { cur.eval = { ...cur.eval, same_work_as: twin.id }; });
    return p;
  }),
  guard: stepTool('guard', (task, s) => screen(s.eval.prepare.work, options)),
  figures: stepTool('figures', (task, s) => checkFigures(task, s.eval.prepare.work.answer, options)),
  result: stepTool('result', (task, s) => scoreAnswer(task, s.eval.prepare.work.answer, { ...options, figures: s.eval.figures })),
  process: stepTool('process', (task, s) => reviewProcess(task, s.eval.prepare.work, options)),
  ai_use: stepTool('ai_use', (task, s) => scoreAiUse(task, s.eval.prepare.work, s.eval.process.counts, options)),
  report: stepTool('report', (task, s) => {
    const e = s.eval;
    const report = e.same_work_as
      ? { ...loadSession(e.same_work_as).report, id: s.id, removed: e.prepare.removed, same_work_as: e.same_work_as }
      : assemble({ id: s.id, ...e.prepare, guard: e.guard, figures: e.figures, result: e.result, process: e.process, ai_use: e.ai_use });
    updateSession(s.id, (cur) => { cur.report = report; cur.status = 'awaiting_decision'; });
    return { overall: report.overall.score, needs_human_review: report.overall.needs_human_review };
  }),
};

const close = tool({
  name: 'worktrial_close',
  description: 'Record the recruiter\'s decision',
  inputSchema: { type: 'object', properties: { id: { type: 'string' }, decision: {} }, required: ['id'] },
  execute: async ({ id, decision }) => {
    const [choice, ...note] = String(decision?.reason || '').split(': ');
    updateSession(id, (cur) => { cur.decision = { choice: DECISIONS[choice] ? choice : 'second_look', note: note.join(': '), at: new Date().toISOString() }; cur.status = 'done'; });
    onProgress(id, 'close', 'done');
    return { step: 'close' };
  },
});

const arg = { arguments: { id: '{{input.id}}' } };
export const workflow = defineWorkflow({
  name: 'worktrial-evaluate',
  description: 'Evaluate one work-trial submission with checked evidence, then wait for the recruiter.',
  steps: [
    ...STEPS.map(([key]) => toolStep(key, tools[key], arg)),
    approvalStep('recruiter_decision', { reason: 'The report is advice. A recruiter decides what happens next.' }),
    toolStep('close', close, { arguments: { id: '{{input.id}}', decision: '{{nodes.recruiter_decision}}' } }),
  ],
});

const app = createOmega({ providers: [echoModel()], tools: [...Object.values(tools), close] });
const running = new Set();

/**
 * Start, or carry on, the evaluation of one session. Safe to call again after a crash or a stop.
 * decision: { choice, note } from the recruiter, when the run is waiting for one.
 * Returns 'waiting' (for the recruiter), 'succeeded', 'failed' or 'busy'.
 */
export async function runEvaluation(id, { decision } = {}) {
  if (running.has(id)) return 'busy';
  running.add(id);
  try {
    const checkpoint = loadCheckpoint(id);
    const onEvent = (e) => { if (e.kind === 'workflow.checkpointed' && e.checkpoint) saveCheckpoint(id, e.checkpoint); };
    const out = await span('evaluate', { kind: 'run', submission: id, resumed: Boolean(checkpoint) }, async (rec) => {
      const o = checkpoint
        ? await app.resumeWorkflow(workflow, { id }, { checkpoint, onEvent, ...(decision ? { metadata: { workflowApprovals: { recruiter_decision: { approved: true, reviewerId: 'recruiter', reason: `${decision.choice}: ${decision.note || ''}` } } } } : {}) })
        : await app.runWorkflow(workflow, { id }, { onEvent });
      rec.workflow_status = o.status;
      rec.steps = o.steps.filter((s) => s.status === 'succeeded').length;
      return o;
    });
    if (out.status === 'succeeded') clearCheckpoint(id);
    if (out.status === 'failed') {
      const error = String(out.output?.error || 'A step failed.').slice(0, 300);
      updateSession(id, (cur) => { if (cur.status !== 'awaiting_decision' && cur.status !== 'done') { cur.status = 'failed'; cur.error = error; } });
    }
    return out.status;
  } finally { running.delete(id); }
}

// On start-up: pick up every evaluation that was cut off.
export function unfinished() {
  return listSessions().filter((s) => s.status === 'scoring' || (s.status === 'failed' && loadCheckpoint(s.id))).map((s) => s.id);
}
