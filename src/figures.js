// Made-up data check. Code lists every figure in the answer that does not appear in the materials.
// Some of those are honest: the candidate's own sums, or a stated assumption. The model sorts each
// one into derived / assumption / unsupported, and code throws away any verdict about a figure that
// is not on the list, so the model cannot invent a figure to complain about.
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { taskBlock } from './score.js';

// "£52,800" -> "52800", "6.0%" -> "6%". Small plain counts ("3 options") are left out.
export function figuresIn(text) {
  const out = new Map();
  for (const m of String(text ?? '').matchAll(/£?\d(?:[\d,]*\d)?(?:\.\d+)?%?/g)) {
    const raw = m[0];
    let n = raw.replace(/[£,]/g, '');
    const pct = n.endsWith('%');
    const num = Number(pct ? n.slice(0, -1) : n);
    if (!Number.isFinite(num)) continue;
    if (!pct && !raw.startsWith('£') && !/[.,]/.test(raw) && num < 100) continue;
    const key = `${num}${pct ? '%' : ''}`;
    if (!out.has(key)) out.set(key, raw);
  }
  return out;   // key -> the figure as first written
}

export function outsideFigures(task, answer) {
  const known = figuresIn([task.brief, task.deliverable, ...task.materials.map((m) => m.content)].join('\n'));
  return [...figuresIn(answer)].filter(([k]) => !known.has(k)).map(([, raw]) => raw);
}

const Schema = z.object({
  figures: z.array(z.object({
    figure: z.string(),
    verdict: z.enum(['derived', 'assumption', 'unsupported']),
    note: z.string(),
  })),
});

export async function checkFigures(task, answer, { ask = realAsk } = {}) {
  return span('figures', { kind: 'step' }, async (rec) => {
    const list = outsideFigures(task, answer);
    rec.outside = list.length;
    if (!list.length) return [];
    const res = await ask({
      step: 'figures', schema: Schema,
      system: 'You check the figures in a written answer to a work task. You are given a list of figures that appear in the answer but not in the materials. Sort each one. Return exactly the figures on the list, written exactly as listed.',
      user: `${taskBlock(task)}\n\n## The answer\n${answer}\n\n## Figures in the answer that are not in the materials\n${list.map((f) => `- ${f}`).join('\n')}\n\nFor each figure choose:\n- derived: it can be worked out from numbers in the materials (say how in the note, e.g. "96,000 x 0.55"), even if the sum has a small slip or rounding;\n- assumption: the answer itself marks it as an assumption, estimate or example;\n- unsupported: presented as a fact or a source figure, but nothing in the materials gives it and no sum from the materials produces it.\nNote: one short sentence.`,
    });
    const allowed = new Set(list);
    const seen = new Set();
    const kept = res.figures.filter((f) => allowed.has(f.figure) && !seen.has(f.figure) && seen.add(f.figure));
    // A figure the model skipped is not waved through: it is left for a person.
    for (const f of list) if (!seen.has(f)) kept.push({ figure: f, verdict: 'unchecked', note: 'The checker did not return this figure.' });
    rec.unsupported = kept.filter((f) => f.verdict === 'unsupported').length;
    return kept;
  });
}
