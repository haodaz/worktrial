// Step 1. Company brief + role -> one work task: what to do, the papers the candidate gets,
// at least one wrong number planted in those papers, and the scoring guide.
// The model writes; the code below checks what it wrote and refuses a task that breaks the rules.
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { contains } from './text.js';

const TaskSchema = z.object({
  title: z.string(),
  brief: z.string(),
  deliverable: z.string(),
  materials: z.array(z.object({ id: z.string(), title: z.string(), content: z.string() })),
  planted_errors: z.array(z.object({
    material_id: z.string(),
    wrong_text: z.string(),
    right_text: z.string(),
    how_to_spot: z.string(),
  })),
  rubric: z.array(z.object({
    id: z.string(),
    title: z.string(),
    good_looks_like: z.string(),
    weight: z.number(),
    depends_on: z.array(z.string()),
    rewards_spotting_error: z.boolean(),
    basis_id: z.string(),      // id of a professional standard in the pack, or "task"
    basis_clause: z.string(),  // the clause of that standard, or ""
    inside_window: z.array(z.string()),   // different acceptable ways of doing this line
    outside_window: z.array(z.string()),  // what falls short
  })),
});

const SYSTEM = `You design short work-sample tasks for hiring. A candidate does one real piece of the job in about 45 minutes, in writing, and is judged on that work alone.
Use only facts from the company brief. Any figure you have to invent must be plausible for a company of that size.
Write in plain English. Do not address the candidate by any personal detail.`;

const instructions = (brief, role, standards = []) => `## Company brief
${brief}

## Role
${role}

## What to produce
- title: 4 to 9 words.
- brief: 120 to 220 words, written as the manager handing over the work: the situation, what to do, who will read it.
- deliverable: one sentence saying what the candidate hands in (a written answer of 300 to 600 words).
- materials: 2 or 3 papers the candidate would really be given (a table, an email, a short report). Ids m1, m2, m3. Each 100 to 300 words. Tables as Markdown tables.
- planted_errors: plant exactly one or two wrong numbers in the materials, the kind a careful person catches by checking one paper against another or by redoing a sum. For each: material_id, wrong_text (copied character for character from that material, 3 to 12 words including the wrong number), right_text (what it should say), how_to_spot (one sentence). The materials themselves must not point out the error.
- rubric: 4 to 6 lines, ids r1, r2, ... Each: title (at most 8 words), good_looks_like (one or two sentences describing what a strong answer does, observable in the text), weight (all weights add up to 100), depends_on (ids of earlier lines this one builds on, or an empty list), rewards_spotting_error (true for the line that rewards catching a planted error; at least one line must be true).
  Order the lines so that foundations come first: understands the problem, checks the data, analyses, recommends.
  Each line also has basis_id and basis_clause, explained below.
  Acceptable work is a window, not one model answer: inside_window lists 2 to 4 different ways a competent person in this job might do the line, any one of which is good enough; outside_window lists 1 to 3 things that fall short. Each is one short sentence describing a way of working that a reader can see in the text. Write them as a senior colleague would brief a newcomer before any task of this kind: they must hold for a different company with different papers. So no names, no numbers, no dates and no findings from this task or its materials, and nothing that gives away a planted error. A program rejects any entry that contains a digit or repeats a run of words from the materials.

${standardsBlock(standards)}${standards.length ? '\nBuild the task so that at least one of these standards matters to doing it well, and let the materials contain what a candidate needs in order to apply it. Do not quote the standard in the materials: a strong candidate should know to reach for it.' : ''}`;

// Rules a task must pass before anyone sees it. Returns a list of problems; empty means fine.
export function checkTask(t, standards = []) {
  const problems = [];
  const mats = new Map((t.materials || []).map((m) => [m.id, m]));
  if (mats.size < 2) problems.push('There must be at least 2 materials.');
  if (!t.planted_errors?.length) problems.push('There must be at least one planted wrong number.');
  for (const e of t.planted_errors || []) {
    const m = mats.get(e.material_id);
    if (!m) { problems.push(`Planted error points at "${e.material_id}", which is not a material.`); continue; }
    if (!/\d/.test(e.wrong_text)) problems.push(`Planted error "${e.wrong_text}" contains no number.`);
    if (!contains(m.content, e.wrong_text)) problems.push(`Planted error "${e.wrong_text}" does not appear word for word in ${m.id}.`);
    if (contains(m.content, e.right_text)) problems.push(`The corrected text "${e.right_text}" already appears in ${m.id}, so nothing is wrong there.`);
  }
  const ids = new Set((t.rubric || []).map((r) => r.id));
  if (ids.size < 4 || ids.size > 6) problems.push('The rubric must have 4 to 6 lines with different ids.');
  if (!(t.rubric || []).some((r) => r.rewards_spotting_error)) problems.push('No rubric line rewards spotting the planted error.');
  for (const r of t.rubric || []) {
    if (!(r.weight > 0)) problems.push(`Rubric line ${r.id} has no weight.`);
    for (const d of r.depends_on || []) if (!ids.has(d) || d === r.id) problems.push(`Rubric line ${r.id} depends on "${d}", which is not another line.`);
    problems.push(...checkBasis(r, standards), ...checkWindow(r, t));
  }
  if (standards.length && !(t.rubric || []).some((r) => r.basis_id && r.basis_id !== 'task')) problems.push('Standards were supplied but no rubric line cites one. At least one line must rest on a listed standard and clause.');
  return problems;
}

// A cited standard and clause must really be in the pack. "task" (or nothing) means the line rests on the task itself.
export function checkBasis(r, standards = []) {
  if (!r.basis_id || r.basis_id === 'task') return [];
  const s = standards.find((x) => x.id === r.basis_id);
  if (!s) return [`Line ${r.id} cites "${r.basis_id}", which is not in the pack of standards. Cite a standard from the pack, or use "task".`];
  if (!s.key_points.some((k) => k.clause === r.basis_clause)) return [`Line ${r.id} cites clause "${r.basis_clause}" of ${s.id}, which is not one of its listed clauses (${s.key_points.map((k) => k.clause).join('; ')}).`];
  return [];
}
// The window is only asked of guides the model writes (older tasks and hand-written ones may have none).
// The window is also the briefing an AI gets before it does the task, so it must describe a way of
// working and never this task's answer. Code cannot judge meaning, but it can refuse the two obvious
// leaks: any digit, and any run of five words lifted from the papers or from a planted error.
const wordsOf = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
export function leaks(entry, sources) {
  if (/\d/.test(entry)) return 'contains a number';
  const w = wordsOf(entry);
  const hay = sources.map((x) => ` ${wordsOf(x).join(' ')} `);
  for (let i = 0; i + 5 <= w.length; i++) { const run = ` ${w.slice(i, i + 5).join(' ')} `; if (hay.some((h) => h.includes(run))) return `repeats "${w.slice(i, i + 5).join(' ')}" from the materials`; }
  return null;
}
export function checkWindow(r, task = null) {
  if (r.inside_window === undefined) return [];
  const problems = [];
  const sources = task ? [...(task.materials || []).map((m) => m.content), ...(task.planted_errors || []).flatMap((e) => [e.wrong_text, e.right_text, e.how_to_spot])] : [];
  for (const entry of [...r.inside_window, ...(r.outside_window || [])]) { const why = leaks(entry, sources); if (why) problems.push(`Line ${r.id}: the window entry "${entry.slice(0, 70)}" ${why}. Describe the way of working only, in words that would fit another company.`); }
  if (r.inside_window.filter((x) => x.trim()).length < 2) problems.push(`Line ${r.id} needs at least 2 different acceptable ways in inside_window: good work is a range, not a single answer.`);
  if (!(r.outside_window || []).some((x) => x.trim())) problems.push(`Line ${r.id} needs at least 1 entry in outside_window.`);
  return problems;
}
const withBasis = (rubric) => rubric.map(({ inside_window, outside_window, ...r }) => ({ ...r,
  basis: !r.basis_id || r.basis_id === 'task' ? null : { id: r.basis_id, clause: r.basis_clause },
  ...(inside_window ? { window: { inside: inside_window.filter((x) => x.trim()), outside: (outside_window || []).filter((x) => x.trim()) } } : {}) }));

// Weights always add up to exactly 100, whatever the model wrote.
export function fixWeights(rubric) {
  const sum = rubric.reduce((a, r) => a + r.weight, 0) || 1;
  const out = rubric.map((r) => ({ ...r, weight: Math.round((r.weight / sum) * 100) }));
  const drift = 100 - out.reduce((a, r) => a + r.weight, 0);
  if (out.length) out[0].weight += drift;
  return out;
}

export async function makeTask({ brief, role }, { ask = realAsk, standards = [] } = {}) {
  return span('task', { kind: 'step', role, standards: standards.length }, async (rec) => {
    let user = instructions(brief, role, standards);
    for (let attempt = 1; attempt <= 2; attempt++) {
      const draft = await ask({ step: attempt === 1 ? 'task' : 'task_retry', system: SYSTEM, user, schema: TaskSchema });
      const problems = checkTask(draft, standards);
      rec.attempts = attempt;
      rec.problems = problems;
      if (!problems.length) return { ...draft, role, rubric: withBasis(fixWeights(draft.rubric)), standards };
      user = `${instructions(brief, role, standards)}\n\n## Your previous draft was rejected by an automatic check\n${problems.map((p) => `- ${p}`).join('\n')}\nWrite the whole task again and fix these.`;
    }
    throw new Error(`The task failed its checks twice: ${rec.problems.join(' ')}`);
  });
}

// What the candidate is allowed to see: no scoring guide, no list of planted errors.
export function candidateView(t) {
  return { title: t.title, brief: t.brief, deliverable: t.deliverable, materials: t.materials };
}

// ---- A scoring guide for a task that already exists.
// Many real tasks arrive with a brief and materials but no scoring guide. The agent writes one; code
// checks it the same way (4 to 6 lines, weights to 100, dependencies point at real lines, and, when a
// pack of professional standards is supplied, every cited standard and clause really is in the pack).
const RubricSchema = z.object({
  rubric: z.array(z.object({
    id: z.string(),
    title: z.string(),
    good_looks_like: z.string(),
    weight: z.number(),
    depends_on: z.array(z.string()),
    basis_id: z.string(),      // id of a standard in the pack, or "task" when the line rests on the task itself
    basis_clause: z.string(),  // the clause of that standard, or "" for "task"
    inside_window: z.array(z.string()),
    outside_window: z.array(z.string()),
  })),
});

export function checkRubric(rubric, standards = [], task = null) {
  const problems = [];
  const ids = new Set(rubric.map((r) => r.id));
  if (ids.size < 4 || ids.size > 6 || ids.size !== rubric.length) problems.push('The scoring guide must have 4 to 6 lines with different ids.');
  for (const r of rubric) {
    if (!(r.weight > 0)) problems.push(`Line ${r.id} has no weight.`);
    for (const d of r.depends_on || []) if (!ids.has(d) || d === r.id) problems.push(`Line ${r.id} depends on "${d}", which is not another line.`);
    problems.push(...checkBasis(r, standards), ...checkWindow(r, task));
  }
  return problems;
}

const standardsBlock = (standards) => (standards.length ? `## Professional standards you may cite (only these)\n${standards.map((s) => `### ${s.id} · ${s.code} · ${s.title} (${s.jurisdiction}; ${s.status})\n${s.key_points.map((k) => `- clause "${k.clause}": ${k.point}`).join('\n')}`).join('\n\n')}\n\nWhere a line of the guide tests something one of these clauses requires, set basis_id to the standard's id and basis_clause to the clause exactly as written above. Do not cite anything that is not listed. Where a line rests only on the task, set basis_id to "task" and basis_clause to "".` : 'No pack of standards was supplied: set basis_id to "task" and basis_clause to "" on every line.');

export async function writeRubric(task, { ask = realAsk, standards = [] } = {}) {
  return span('rubric', { kind: 'step', standards: standards.length }, async (rec) => {
    const base = `## The task\n${task.title}\n${task.brief}\nHand in: ${task.deliverable}\n\n## Materials the candidate is given\n${task.materials.map((m) => `### ${m.id} ${m.title}\n${m.content}`).join('\n\n')}\n\n${standardsBlock(standards)}\n\n## What to produce\nA scoring guide of 4 to 6 lines, ids r1, r2, ... Each: title (at most 8 words), good_looks_like (one or two sentences describing what a strong answer does, observable in the text), weight (all weights add up to 100), depends_on (ids of earlier lines this one builds on, or an empty list), basis_id and basis_clause, inside_window and outside_window. Acceptable work is a window, not one model answer: inside_window lists 2 to 4 different ways a competent person in this job might do the line, any one of which is good enough; outside_window lists 1 to 3 things that fall short. Each is one short sentence describing a way of working that a reader can see in the text. Write them as a senior colleague would brief a newcomer before any task of this kind: they must hold for a different company with different papers. So no names, no numbers, no dates and no findings from this task or its materials, and nothing that gives away a planted error. A program rejects any entry that contains a digit or repeats a run of words from the materials. Order the lines so that foundations come first. Write in the language of the task.`;
    let user = base;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const { rubric } = await ask({ step: attempt === 1 ? 'rubric' : 'rubric_retry', schema: RubricSchema, user,
        system: 'You write scoring guides for hiring work tasks. A guide says what a strong answer does, line by line, so that a scorer can find evidence for each line in the answer. Use only the task, its materials and the standards you are given.' });
      const problems = checkRubric(rubric, standards, task);
      rec.attempts = attempt; rec.problems = problems;
      if (!problems.length) return withBasis(fixWeights(rubric));
      user = `${base}\n\n## Your previous guide was rejected by an automatic check\n${problems.map((p) => `- ${p}`).join('\n')}\nWrite the whole guide again and fix these.`;
    }
    throw new Error(`The scoring guide failed its checks twice: ${rec.problems.join(' ')}`);
  });
}
