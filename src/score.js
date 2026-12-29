// Scoring with checked evidence. Used twice: for the written answer, and for how the person worked with AI.
//
// The model reads the evidence text and, for every line of a scoring guide, picks a level, copies one
// quote and gives a reason. It never does arithmetic that counts and is never trusted on a quote:
//   - code checks that each quote really is in the evidence text, word for word;
//   - a line whose quote is not there is sent back once; if the second quote is not there either,
//     the line gets no points and is marked "needs human review";
//   - a line with no quote at all can only sit in the lowest level;
//   - points are pulled into the range of the level, a missing foundation caps what builds on it,
//     and the total is added up here.
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { normalize, contains } from './text.js';

export const BANDS = { L1: [0, 39], L2: [40, 59], L3: [60, 79], L4: [80, 100] };
export const LEVEL_MEANING = 'L1 not shown or wrong (0-39) | L2 partly there (40-59) | L3 solid (60-79) | L4 excellent, with reasons (80-100)';
const MIN_QUOTE = 15;       // characters after tidying; shorter than this proves nothing
const MIN_QUOTE_CJK = 8;    // Chinese, Japanese and Korean say as much in about half the characters
const CAP_BELOW = 40;   // a foundation in the lowest level (missing or wrong) ...
const CAP_AT = 59;      // ... holds the lines that build on it at this
// Acceptable work in a job is a window, not a point: there are several good ways to do a line, and
// anything from this mark up is inside the window.
export const PASS_LINE = 60;

const LineSchema = z.object({
  id: z.string(),
  level: z.enum(['L1', 'L2', 'L3', 'L4']),
  points: z.number(),
  quote: z.string(),
  reason: z.string(),
});
const ScoreSchema = z.object({ lines: z.array(LineSchema), summary: z.string() });
const RescoreSchema = z.object({ lines: z.array(LineSchema) });

const RULES = (evidenceName) => `For every line give: a level, points inside that level's range, one quote, and a one-sentence reason.
The quote is your evidence. Copy it from ${evidenceName} character for character: one continuous passage of 5 to 40 words (10 to 80 characters if the text is in Chinese, Japanese or Korean), no "..." and no rewording. A program will search ${evidenceName} for it.
If nothing there supports the line, return an empty quote and level L1. Never quote from anything else you were shown.
Judge only what is written. Do not give credit for what the writer probably meant.
You see only the work. You know nothing about who did it and must not guess. This is advice for a human recruiter, who makes the decision.`;

export const taskBlock = (task) => `## The task
${task.title}
${task.brief}
Hand in: ${task.deliverable}

## Materials the candidate was given
${task.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}`;

export const errorsBlock = (task) => `## Wrong numbers planted in the materials (the candidate was not told)
${task.planted_errors.map((e) => `- ${e.material_id}: "${e.wrong_text}" should be "${e.right_text}". ${e.how_to_spot}`).join('\n') || '(none listed for this task)'}`;

const windowOf = (r) => (r.window?.inside?.length ? `\n    Inside the acceptable window, any one of these is enough for L3 or above: ${r.window.inside.join(' | ')}\n    Outside the window (L2 or below): ${(r.window.outside || []).join(' | ') || 'none of the above shown'}` : '');
const rubricLines = (lines) => lines.map((r) => `- ${r.id} ${r.title} (weight ${r.weight}): ${r.good_looks_like}${windowOf(r)}`).join('\n');

// Is this quote really in the evidence? Returns 'found', 'none' (no quote given), 'too_short' or 'missing'.
export function checkQuote(quote, evidence) {
  const q = normalize(quote);
  if (!q) return 'none';
  const cjk = (q.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  if (q.length < (cjk >= q.length / 2 ? MIN_QUOTE_CJK : MIN_QUOTE)) return 'too_short';
  return contains(evidence, quote) ? 'found' : 'missing';
}

const clamp = (n, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

// Everything that is arithmetic or a rule. Takes the model's lines after the quote checks.
// caps: { lineId: { max, note } } are limits set by code from counted facts (for example a paste count).
export function settle(rubric, modelLines, caps = {}) {
  const got = new Map(modelLines.map((l) => [l.id, l]));
  const lines = rubric.map((r) => {
    const m = got.get(r.id);
    const base = { id: r.id, title: r.title, weight: r.weight, depends_on: r.depends_on || [] };
    if (!m) return { ...base, status: 'needs_review', level: null, points: null, quote: '', reason: 'The scorer returned nothing for this line.', notes: [] };
    if (m.check === 'missing' || m.check === 'too_short') {
      return { ...base, status: 'needs_review', level: null, points: null, quote: m.quote, quote_check: m.check, reason: m.reason, attempts: m.attempts,
        notes: [`The scorer's quote could not be found${m.attempts > 1 ? ' after a second try' : ''}. No points given; a person should read this line.`] };
    }
    const notes = [];
    let level = m.level;
    if (m.check === 'none' && level !== 'L1') { level = 'L1'; notes.push('No quote supports this line, so it is held at the lowest level.'); }
    let points = clamp(m.points, BANDS[level]);
    const cap = caps[r.id];
    if (cap && points > cap.max) { points = cap.max; level = Object.keys(BANDS).find((k) => points <= BANDS[k][1]); notes.push(cap.note); }
    return { ...base, status: 'scored', level, points, quote: m.check === 'found' ? m.quote : '', quote_check: m.check, reason: m.reason, attempts: m.attempts, notes };
  });

  // A line cannot be solid if what it builds on is missing or wrong.
  const byId = new Map(lines.map((l) => [l.id, l]));
  for (let round = 0, changed = true; changed && round < lines.length; round++) {
    changed = false;
    for (const l of lines) {
      if (l.status !== 'scored') continue;
      const weak = l.depends_on.filter((d) => byId.get(d)?.status === 'scored' && byId.get(d).points < CAP_BELOW);
      if (weak.length && l.points > CAP_AT) {
        l.points_before_cap = l.points; l.points = CAP_AT; l.level = 'L2'; l.capped_by = weak; changed = true;
        l.notes.push(`Held at ${CAP_AT} (was ${l.points_before_cap}) because it builds on ${weak.join(', ')}, which is in the lowest level.`);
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

/**
 * Score one piece of evidence against one guide.
 *   step          name for traces ("score", "ai_use")
 *   role          one sentence telling the model what it is scoring
 *   context       everything the model may read but must not quote (task, materials, counted facts)
 *   rubric        [{ id, title, good_looks_like, weight, depends_on }]
 *   evidence      the only text quotes may come from
 *   evidenceName  what to call it in the instructions ("the answer")
 */
export async function scoreLines({ step, role, context, rubric, evidence, evidenceName, label, caps, summaryAsk, ask = realAsk }) {
  return span(step, { kind: 'step', label }, async (rec) => {
    const system = `${role}\n${RULES(evidenceName)}`;
    const body = `${context}\n\n## Levels\n${LEVEL_MEANING}`;
    const shown = `## ${evidenceName[0].toUpperCase()}${evidenceName.slice(1)} (the only text you may quote)\n${evidence}`;
    const first = await ask({
      step, system, schema: ScoreSchema,
      user: `${body}\n\n## Scoring guide\n${rubricLines(rubric)}\n\n${shown}\n\nScore every line of the guide. Then write a summary of at most 60 words: ${summaryAsk}`,
    });
    const lines = new Map();
    for (const l of first.lines) lines.set(l.id, { ...l, attempts: 1, check: checkQuote(l.quote, evidence) });

    // Every quote is looked up in the evidence. Lines that fail go back to the model once.
    const failed = rubric.filter((r) => ['missing', 'too_short'].includes(lines.get(r.id)?.check));
    rec.quotes_failed_first_pass = failed.map((r) => r.id);
    if (failed.length) {
      const again = await ask({
        step: `${step}_recheck`, system, schema: RescoreSchema,
        user: `${body}\n\n## Lines to score again\n${rubricLines(failed)}\n\n${shown}\n\nA program searched ${evidenceName} for the quotes you gave for these lines and did not find them:\n${failed.map((r) => `- ${r.id}: "${lines.get(r.id).quote}"`).join('\n')}\nScore only these lines again. Copy the quote exactly, or return an empty quote with level L1 if nothing supports the line.`,
      });
      for (const l of again.lines) {
        if (!failed.some((r) => r.id === l.id)) continue;
        lines.set(l.id, { ...l, attempts: 2, check: checkQuote(l.quote, evidence) });
      }
      for (const r of failed) if (lines.get(r.id).attempts === 1) lines.get(r.id).attempts = 2;   // asked again, got nothing back
    }

    const result = { label, ...settle(rubric, [...lines.values()], caps), summary: first.summary };
    rec.total = result.total;
    rec.weight_awaiting_review = result.weight_awaiting_review;
    rec.quotes = result.quotes;
    return result;
  });
}

// The written answer against the task's own scoring guide.
// figures: numbers in the answer that a separate check found no support for in the materials.
export function scoreAnswer(task, answer, { ask, label = 'candidate', figures = [], readings = 2 } = {}) {
  // The scorer is handed the verdict on every figure, so it never has to guess where a number came from
  // (it used to call a correctly worked-out figure "unsourced" while the figure check had cleared it).
  const list = (verdict) => figures.filter((f) => f.verdict === verdict).map((f) => `${f.figure} (${f.note})`).join('; ') || 'none';
  const figureBlock = figures.length
    ? `A separate check has already sorted every figure in the answer that is not in the materials. Take its verdicts as given:
- worked out from the materials, so supported: ${list('derived')}
- stated by the candidate as an assumption, so acceptable: ${list('assumption')}
- unsupported (presented as fact, nothing in the materials gives it): ${list('unsupported')}
- not checked: ${list('unchecked')}
Do not reward reasoning that rests on an unsupported figure. Do not describe any other figure as unsourced, invented or made up.`
    : 'Every figure in the answer appears in the materials.';
  const once = () => scoreLines({
    step: 'score', label, ask, rubric: task.rubric, evidence: answer, evidenceName: 'the answer',
    role: 'You score one written answer to a hiring work task against a fixed scoring guide, one line at a time. Good work is a window, not one model answer: where the guide lists several acceptable ways to do a line, any one of them is enough.',
    context: `${taskBlock(task)}\n\n${errorsBlock(task)}\n\n## Figures\n${figureBlock}${correctionsBlock(task)}`,
    summaryAsk: 'what the work shows, without a verdict on the person.',
  });
  if (readings < 2) return once();
  // The same work is read twice, independently. The gap between the readings is this ruler's error.
  return Promise.all([once(), once()]).then(([a, b]) => combine(a, b));
}

// A recruiter who disagreed with an earlier score on this task wrote down why. The scorer reads that
// every time it scores this task again. It changes how a line is read; it cannot stand in for a quote.
const correctionsBlock = (task) => (task.corrections?.length ? `\n\n## Corrections from recruiters who reviewed earlier scores on this task\nApply these when you read the line they name. They do not replace evidence: every line still needs a quote from the answer.\n${task.corrections.map((c) => `- ${c.line_id}: ${c.note}`).join('\n')}` : '');

const side = (lo, hi) => (lo >= PASS_LINE ? 'inside' : hi < PASS_LINE ? 'outside' : 'edge');
const levelOf = (points) => Object.keys(BANDS).find((k) => points <= BANDS[k][1]);

// Two readings of the same work -> one result with a range. All of it is arithmetic.
//   a line both readings put at 60 or more is inside the window; both below, outside; if they disagree
//   it is on the edge, and so is a total whose range crosses the pass line. Edges go to a person.
export function combine(a, b) {
  const other = new Map(b.lines.map((l) => [l.id, l]));
  const lines = a.lines.map((x) => {
    const y = other.get(x.id);
    if (x.status !== 'scored') return x;
    if (!y || y.status !== 'scored') return y || x;
    const lo = Math.min(x.points, y.points), hi = Math.max(x.points, y.points);
    const points = Math.round((x.points + y.points) / 2);
    const keep = x.quote || !y.quote ? x : y;   // show a reading that has a checked quote
    return { ...keep, points, level: levelOf(points), range: [lo, hi], window: side(lo, hi), notes: [...new Set([...x.notes, ...y.notes])] };
  });
  const earned = lines.reduce((s, l) => s + (l.status === 'scored' ? (l.points * l.weight) / 100 : 0), 0);
  const review = lines.filter((l) => l.status === 'needs_review');
  const lo = Math.min(a.total, b.total), hi = Math.max(a.total, b.total);
  return {
    label: a.label,
    total: Math.round(earned), out_of: 100,
    range: [lo, hi],
    window: { verdict: review.length ? 'edge' : side(lo, hi), pass_line: PASS_LINE, readings: [a.total, b.total], gap: hi - lo },
    weight_awaiting_review: review.reduce((s, l) => s + l.weight, 0),
    quotes: { given: a.quotes.given + b.quotes.given, found: a.quotes.found + b.quotes.found },
    lines, summary: a.summary,
  };
}
