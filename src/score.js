// Steps 2 and 3. Score an answer line by line, then check the evidence.
//
// The model reads the answer and, for every rubric line, picks a level, copies one quote from the
// answer and gives a reason. It never does arithmetic that counts and is never trusted on a quote:
//   - code checks that each quote really is in the answer, word for word;
//   - a line whose quote is not there is sent back once; if the second quote is not there either,
//     the line gets no points and is marked "needs human review";
//   - a line with no quote at all can only sit in the lowest level;
//   - points are pulled into the range of the level, weak foundations cap what builds on them,
//     and the total is added up here.
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { normalize, contains } from './text.js';

export const BANDS = { L1: [0, 39], L2: [40, 59], L3: [60, 79], L4: [80, 100] };
export const LEVEL_MEANING = 'L1 not shown or wrong (0-39) | L2 partly there (40-59) | L3 solid (60-79) | L4 excellent, with reasons (80-100)';
const MIN_QUOTE = 15;   // characters after tidying; shorter than this proves nothing
const CAP_BELOW = 60;   // a foundation under this caps the lines that build on it at 59

const LineSchema = z.object({
  id: z.string(),
  level: z.enum(['L1', 'L2', 'L3', 'L4']),
  points: z.number(),
  quote: z.string(),
  reason: z.string(),
});
const ScoreSchema = z.object({ lines: z.array(LineSchema), summary: z.string() });
const RescoreSchema = z.object({ lines: z.array(LineSchema) });

const SYSTEM = `You score one written answer to a hiring work task against a fixed scoring guide, one line at a time.
You see only the work. You know nothing about who wrote it and must not guess.
For every line give: a level, points inside that level's range, one quote, and a one-sentence reason.
The quote is your evidence. Copy it from the answer character for character: one continuous passage of 5 to 40 words, no "..." and no rewording. A program will search the answer for it.
If nothing in the answer supports the line, return an empty quote and level L1. Never use a quote from the task or the materials.
Judge only what is written. Do not give credit for what the writer probably meant.
This is advice for a human recruiter, who makes the decision.`;

const taskBlock = (task) => `## The task
${task.title}
${task.brief}
Hand in: ${task.deliverable}

## Materials the candidate was given
${task.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}

## Wrong numbers planted in the materials (the candidate was not told)
${task.planted_errors.map((e) => `- ${e.material_id}: "${e.wrong_text}" should be "${e.right_text}". ${e.how_to_spot}`).join('\n')}

## Levels
${LEVEL_MEANING}`;

const rubricLines = (lines) => lines.map((r) => `- ${r.id} ${r.title} (weight ${r.weight}): ${r.good_looks_like}`).join('\n');

// Is this quote really in the answer? Returns 'found', 'none' (no quote given), 'too_short' or 'missing'.
export function checkQuote(quote, answer) {
  const q = normalize(quote);
  if (!q) return 'none';
  if (q.length < MIN_QUOTE) return 'too_short';
  return contains(answer, quote) ? 'found' : 'missing';
}

const clamp = (n, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

// Everything that is arithmetic or a rule. Takes the model's lines after the quote checks.
export function settle(task, modelLines) {
  const got = new Map(modelLines.map((l) => [l.id, l]));
  const lines = task.rubric.map((r) => {
    const m = got.get(r.id);
    const base = { id: r.id, title: r.title, weight: r.weight, depends_on: r.depends_on };
    if (!m) return { ...base, status: 'needs_review', level: null, points: null, quote: '', reason: 'The scorer returned nothing for this line.', notes: [] };
    if (m.check === 'missing' || m.check === 'too_short') {
      return { ...base, status: 'needs_review', level: null, points: null, quote: m.quote, quote_check: m.check, reason: m.reason, attempts: m.attempts,
        notes: [`The scorer's quote could not be found in the answer${m.attempts > 1 ? ' after a second try' : ''}. No points given; a person should read this line.`] };
    }
    const notes = [];
    let level = m.level;
    if (m.check === 'none' && level !== 'L1') { level = 'L1'; notes.push('No quote supports this line, so it is held at the lowest level.'); }
    return { ...base, status: 'scored', level, points: clamp(m.points, BANDS[level]), quote: m.check === 'found' ? m.quote : '', quote_check: m.check, reason: m.reason, attempts: m.attempts, notes };
  });

  // A weak foundation caps what builds on it; the cap travels down the chain.
  const byId = new Map(lines.map((l) => [l.id, l]));
  for (let round = 0, changed = true; changed && round < lines.length; round++) {
    changed = false;
    for (const l of lines) {
      if (l.status !== 'scored') continue;
      const weak = l.depends_on.filter((d) => byId.get(d)?.status === 'scored' && byId.get(d).points < CAP_BELOW);
      if (weak.length && l.points >= CAP_BELOW) {
        l.points = CAP_BELOW - 1; l.level = 'L2'; l.capped_by = weak; changed = true;
        l.notes.push(`Held at ${CAP_BELOW - 1} because it builds on ${weak.join(', ')}, which scored under ${CAP_BELOW}.`);
      }
    }
  }

  const earned = lines.reduce((a, l) => a + (l.status === 'scored' ? (l.points * l.weight) / 100 : 0), 0);
  const review = lines.filter((l) => l.status === 'needs_review');
  const quoted = lines.filter((l) => l.quote_check && l.quote_check !== 'none');
  return {
    total: Math.round(earned),
    out_of: 100,
    weight_awaiting_review: review.reduce((a, l) => a + l.weight, 0),
    quotes: { given: quoted.length, found: quoted.filter((l) => l.quote_check === 'found').length },
    lines,
  };
}

export async function scoreAnswer(task, answer, { ask = realAsk, label = 'candidate' } = {}) {
  return span('score', { kind: 'step', label }, async (rec) => {
    const first = await ask({
      step: 'score', system: SYSTEM, schema: ScoreSchema,
      user: `${taskBlock(task)}\n\n## Scoring guide\n${rubricLines(task.rubric)}\n\n## The answer\n${answer}\n\nScore every line of the guide. Then write a summary of at most 60 words that says what the work shows, without a verdict on the person.`,
    });
    const lines = new Map();
    for (const l of first.lines) lines.set(l.id, { ...l, attempts: 1, check: checkQuote(l.quote, answer) });

    // Step 3: every quote is looked up in the answer. Lines that fail go back to the model once.
    const failed = task.rubric.filter((r) => ['missing', 'too_short'].includes(lines.get(r.id)?.check));
    rec.quotes_failed_first_pass = failed.map((r) => r.id);
    if (failed.length) {
      const again = await ask({
        step: 'rescore', system: SYSTEM, schema: RescoreSchema,
        user: `${taskBlock(task)}\n\n## Lines to score again\n${rubricLines(failed)}\n\n## The answer\n${answer}\n\nA program searched the answer for the quotes you gave for these lines and did not find them:\n${failed.map((r) => `- ${r.id}: "${lines.get(r.id).quote}"`).join('\n')}\nScore only these lines again. Copy the quote exactly from the answer, or return an empty quote with level L1 if nothing supports the line.`,
      });
      for (const l of again.lines) {
        if (!failed.some((r) => r.id === l.id)) continue;
        lines.set(l.id, { ...l, attempts: 2, check: checkQuote(l.quote, answer) });
      }
      for (const r of failed) if (lines.get(r.id).attempts === 1) lines.get(r.id).attempts = 2;   // asked again, got nothing back
    }

    const result = { label, ...settle(task, [...lines.values()]), summary: first.summary, decision: 'This score is advice. The recruiter decides.' };
    rec.total = result.total;
    rec.weight_awaiting_review = result.weight_awaiting_review;
    rec.quotes = result.quotes;
    return result;
  });
}
