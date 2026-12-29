// The AI does the same task first, from the same brief and materials, and is scored by the same
// guide and the same checks. A recruiter then reads every candidate next to "what an AI alone gets".
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { candidateView } from './task.js';
import { scoreAnswer } from './score.js';

export const WORD_LIMIT = 600;
export const words = (text) => (String(text).trim() ? String(text).trim().split(/\s+/).length : 0);

// The AI gets exactly what a candidate gets: no scoring guide, no list of planted errors, and the same
// word limit. Models tend to run long, which would make the baseline an unfair bar, so code counts the
// words and sends an over-long answer back once.
export async function baselineAnswer(task, { ask = realAsk } = {}) {
  const t = candidateView(task);
  const system = `You are doing a work task yourself, as well as you can, using only the brief and the materials you are given. Write the answer the brief asks for, in plain text. Hard limit: ${WORD_LIMIT} words.`;
  const user = `## ${t.title}\n${t.brief}\nHand in: ${t.deliverable}\n\n${t.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}`;
  let best = await ask({ step: 'baseline', system, user });
  for (let attempt = 0; attempt < 2 && words(best) > WORD_LIMIT; attempt++) {
    const next = await ask({ step: 'baseline_shorten', system, user: `${user}\n\n## Your answer was ${words(best)} words, over the limit of ${WORD_LIMIT}\n${best}\n\nRewrite it in at most ${WORD_LIMIT - 60} words, counting every number and table cell as a word. Keep the checks and the sums that matter most; cut the rest.` });
    if (words(next) < words(best)) best = next;
  }
  return best;
}

export async function runBaseline(task, { ask = realAsk } = {}) {
  return span('baseline', { kind: 'step' }, async () => {
    const answer = await baselineAnswer(task, { ask });
    return { answer, result: await scoreAnswer(task, answer, { ask, label: 'AI baseline' }) };
  });
}

// Line by line: the candidate next to the AI.
export function compare(result, baseline) {
  const b = new Map(baseline.lines.map((l) => [l.id, l]));
  return {
    candidate_total: result.total,
    baseline_total: baseline.total,
    lines: result.lines.map((l) => ({ id: l.id, title: l.title, candidate: l.points, baseline: b.get(l.id)?.points ?? null })),
  };
}
