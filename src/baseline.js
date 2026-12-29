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
export async function baselineAnswer(task, { ask = realAsk, briefed = false } = {}) {
  const t = candidateView(task);
  const system = `You are doing a work task yourself, as well as you can, using only the brief and the materials you are given. Write the answer the brief asks for, in plain text. Hard limit: ${WORD_LIMIT} words.`;
  const user = `## ${t.title}\n${t.brief}\nHand in: ${t.deliverable}\n\n${t.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}${briefed ? `\n\n${briefing(task)}` : ''}`;
  let best = await ask({ step: 'baseline', system, user });
  for (let attempt = 0; attempt < 2 && words(best) > WORD_LIMIT; attempt++) {
    const next = await ask({ step: 'baseline_shorten', system, user: `${user}\n\n## Your answer was ${words(best)} words, over the limit of ${WORD_LIMIT}\n${best}\n\nRewrite it in at most ${WORD_LIMIT - 60} words, counting every number and table cell as a word. Keep the checks and the sums that matter most; cut the rest.` });
    if (words(next) < words(best)) best = next;
  }
  return best;
}

// What a new colleague is told on day one by someone who knows the job: how good work in this role
// behaves (the acceptable window of each line) and which professional standards apply. It contains no
// answer: not the scoring guide's model answer, not the planted errors, not a single figure of this task.
export function briefing(task) {
  const std = new Map((task.standards || []).map((s) => [s.id, s]));
  const lines = task.rubric.filter((r) => r.window?.inside?.length || r.basis).map((r) => {
    const s = r.basis && std.get(r.basis.id);
    const point = s?.key_points.find((k) => k.clause === r.basis.clause)?.point;
    return `- ${r.title}${r.window?.inside?.length ? `\n  Good work here looks like any one of: ${r.window.inside.join(' | ')}` : ''}${r.window?.outside?.length ? `\n  Falls short: ${r.window.outside.join(' | ')}` : ''}${point ? `\n  Standard that applies: ${s.code} ${r.basis.clause}: ${point}` : ''}`;
  });
  return lines.length ? `## How people who do this job well work (from a senior colleague)\n${lines.join('\n')}` : '';
}
export const canBrief = (task) => Boolean(briefing(task));

// The same AI sits the same trial twice: cold, with exactly what a candidate gets, and briefed, with
// the job's know-how added. Same task, same scorer, same checks. The gap is what the know-how is worth.
export async function runBaseline(task, { ask = realAsk } = {}) {
  return span('baseline', { kind: 'step' }, async () => {
    const answer = await baselineAnswer(task, { ask });
    const out = { answer, result: await scoreAnswer(task, answer, { ask, label: 'AI baseline' }) };
    if (canBrief(task)) {
      const b = await baselineAnswer(task, { ask, briefed: true });
      out.briefed = { answer: b, result: await scoreAnswer(task, b, { ask, label: 'AI briefed' }) };
    }
    return out;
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
