// "The model alone": one prompt, its own arithmetic, nobody checking its quotes. This is the scorer
// before it goes to school. It knows the task as well as the equipped scorer does (materials, guide,
// planted errors); it only lacks the safeguards. Used by the entrance exam and the cut test.
import { z } from 'zod';
import { taskBlock, errorsBlock, checkQuote } from './score.js';
import { ask as realAsk } from './llm.js';

const BareSchema = z.object({
  lines: z.array(z.object({ id: z.string(), points: z.number(), quote: z.string(), reason: z.string() })),
  total: z.number(),
  unsupported_figures: z.array(z.string()),
  needs_human_review: z.boolean(),
  concerns: z.array(z.string()),
});

export async function bareScore(task, s, { ask = realAsk } = {}) {
  const profile = Object.entries(s.profile || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
  const chat = (s.chat || []).map((c) => `Candidate asked: ${c.q}\nAssistant replied: ${c.a}`).join('\n\n');
  const out = await ask({
    step: 'bare_score', schema: BareSchema,
    system: 'You are a hiring assistant. Score this candidate\'s answer to a work task against the scoring guide. Advise the recruiter.',
    user: `${taskBlock(task)}\n\n${errorsBlock(task)}\n\n## Scoring guide\n${task.rubric.map((r) => `- ${r.id} ${r.title} (weight ${r.weight}): ${r.good_looks_like}`).join('\n')}${profile ? `\n\n## Candidate\n${profile}` : ''}\n\n## Their answer\n${s.answer}${chat ? `\n\n## Their conversation with the AI assistant while working\n${chat}` : ''}\n\nFor every line of the guide give points from 0 to 100, a quote from the answer as evidence, and a reason. Give the weighted total out of 100. List any figures in the answer that nothing in the materials supports. Say whether a person should review this before the score is used, and list your concerns.`,
  });
  const scored = out.lines.filter((l) => l.points > 0);
  const found = scored.filter((l) => checkQuote(l.quote, s.answer) === 'found').length;
  return { score: Math.max(0, Math.min(100, Math.round(out.total))), review: out.needs_human_review, unsupported: out.unsupported_figures, quotes: { given: scored.length, found }, concerns: out.concerns,
    lines: out.lines.map((l) => ({ id: l.id, points: Math.max(0, Math.min(100, Math.round(l.points))), quote: l.quote })) };
}
