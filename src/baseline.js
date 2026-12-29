// The AI does the same task first, from the same brief and materials, and is scored by the same
// guide and the same checks. A recruiter then reads every candidate next to "what an AI alone gets".
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { candidateView } from './task.js';
import { scoreAnswer } from './score.js';

export async function runBaseline(task, { ask = realAsk } = {}) {
  return span('baseline', { kind: 'step' }, async () => {
    const t = candidateView(task);   // the AI gets exactly what a candidate gets: no scoring guide, no list of planted errors
    const answer = await ask({
      step: 'baseline',
      system: 'You are doing a work task yourself, as well as you can, using only the brief and the materials you are given. Write the answer the brief asks for, in plain text, 300 to 600 words.',
      user: `## ${t.title}\n${t.brief}\nHand in: ${t.deliverable}\n\n${t.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}`,
    });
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
