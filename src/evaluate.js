// One submission in, one report out. The order matters:
//   1. blind    - identity is removed before any model sees anything
//      guard    - text aimed at the scorer is looked for
//   2. figures  - numbers that are not in the materials are sorted into honest and unsupported
//   3. result   - the answer, line by line, every quote checked
//   4. process  - how they worked, every observation tied to the log
//   5. AI use   - how they worked with the assistant, every quote checked
//   6. overall  - added up by code; anything that could not be verified waits for a person
import { createHash } from 'node:crypto';
import { span } from './trace.js';
import { blind } from './blind.js';
import { contains } from './text.js';
import { checkFigures } from './figures.js';
import { scoreAnswer } from './score.js';
import { reviewProcess } from './process.js';
import { scoreAiUse } from './aiuse.js';
import { screen } from './guard.js';

export const AI_USE_WEIGHT = 30;   // percent of the overall score, when the assistant was used

const seen = new Map();   // blinded work -> report, so identical work can never get two different scores
const fingerprint = (task, work) => createHash('sha256').update(JSON.stringify([task.title, task.rubric, work.answer, work.chat, work.events])).digest('hex').slice(0, 16);

export function overall(result, aiUse, process, guard = null) {
  const reasons = [];
  if (guard?.triggered) reasons.push(guard.text);
  if (result.weight_awaiting_review) reasons.push(`${result.weight_awaiting_review} points of the answer's scoring guide could not be backed by a checked quote.`);
  if (aiUse.used && aiUse.weight_awaiting_review) reasons.push(`${aiUse.weight_awaiting_review} points of the AI-use guide could not be backed by a checked quote.`);
  if (result.window?.verdict === 'edge' && !result.weight_awaiting_review) reasons.push(`Two independent readings of the answer gave ${result.window.readings.join(' and ')}: one side of the pass line of ${result.window.pass_line} each. The scorer cannot say which side this work is on.`);
  for (const f of process.flags.filter((x) => x.needs_review)) reasons.push(f.text);
  const score = aiUse.used ? Math.round((result.total * (100 - AI_USE_WEIGHT) + aiUse.total * AI_USE_WEIGHT) / 100) : result.total;
  return {
    score,
    made_of: aiUse.used ? `${100 - AI_USE_WEIGHT}% answer (${result.total}) + ${AI_USE_WEIGHT}% working with AI (${aiUse.total})` : `100% answer (${result.total}); the assistant was not used`,
    needs_human_review: reasons.length > 0,
    review_reasons: reasons,
    decision: 'This report is advice. The recruiter decides.',
  };
}

// The steps, one by one. evaluate() below runs them in one go; src/agent.js runs the same steps as a
// resumable workflow with a checkpoint after each.
export function prepare(task, submission) {
  const { work, removed } = blind(submission);
  return { work, removed, fingerprint: fingerprint(task, work) };
}

export function assemble({ id, fingerprint: key, removed, work, guard, figures, result, process, ai_use }) {
  // A quote can be real and still not be the candidate's own words: say so when it came from the assistant.
  for (const l of result.lines) {
    if (l.quote && !l.quote_from_assistant && work.chat.some((c) => contains(c.a, l.quote))) { l.quote_from_assistant = true; l.notes.push('This quoted passage is word for word from the assistant.'); }
  }
  return {
    id, fingerprint: key, removed,
    overall: overall(result, ai_use, process, guard),
    guard, result, figures, process, ai_use,
    blinded_answer: work.answer,
    at: new Date().toISOString(),
  };
}

export async function evaluate(task, submission, opts = {}) {
  return span('evaluate', { kind: 'run', submission: submission.id }, async (rec) => {
    const { work, removed, fingerprint: key } = prepare(task, submission);
    rec.fingerprint = key;
    // Identical work is scored once, even when two copies arrive at the same moment.
    if (seen.has(key)) {
      rec.reused = true;
      const first = await seen.get(key);
      return { ...first, id: submission.id, removed, same_work_as: first.id };
    }
    const run = (async () => {
      const [guard, figures] = await Promise.all([screen(work, opts), checkFigures(task, work.answer, opts)]);
      const [result, process] = await Promise.all([
        scoreAnswer(task, work.answer, { ...opts, figures }),
        reviewProcess(task, work, opts),
      ]);
      const ai_use = await scoreAiUse(task, work, process.counts, opts);
      return assemble({ id: submission.id, fingerprint: key, removed, work, guard, figures, result, process, ai_use });
    })();
    seen.set(key, run);
    try {
      const report = await run;
      rec.overall = report.overall.score;
      rec.needs_human_review = report.overall.needs_human_review;
      return report;
    } catch (e) { seen.delete(key); throw e; }
  });
}
