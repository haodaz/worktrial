// Process evaluation: how the person worked, read from the workspace's own log.
//
// Three layers, from hardest to softest evidence:
//   1. counts   - computed by code from the log (what was opened, typed, pasted, asked, how long);
//   2. flags    - fixed rules on those counts (for example "most of the answer arrived in one paste");
//   3. observations - written by the model, and every one must point at numbered log entries.
//      Code checks the entries exist; an observation that points at nothing real is dropped and counted.
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { normalize } from './text.js';

export const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// Give every log entry an id (e1, e2, ...) so observations can point at it.
export function numbered(events) {
  return [...events].sort((a, b) => a.t - b.t).map((e, i) => ({ ...e, eid: `e${i + 1}` }));
}

// Share of the answer (by length) made of sentences that appear word for word in the assistant's replies.
export function verbatimShare(answer, replies) {
  const sentences = String(answer).split(/(?<=[.!?])\s+|\n+/).map(normalize).filter((s) => s.length >= 30);
  if (!sentences.length || !replies.length) return 0;
  const pool = normalize(replies.join('\n'));
  const total = sentences.reduce((n, s) => n + s.length, 0);
  const hit = sentences.filter((s) => pool.includes(s)).reduce((n, s) => n + s.length, 0);
  return Math.round((hit / total) * 100);
}

export function counts(task, { answer, events, chat }) {
  const ev = numbered(events);
  const of = (type) => ev.filter((e) => e.type === type);
  const sum = (list) => list.reduce((n, e) => n + (Number(e.chars) || 0), 0);
  const pastes = of('paste');
  const firstAsk = of('ai_ask')[0]?.t ?? null;
  const firstWrite = ev.find((e) => ['type', 'paste', 'ai_insert'].includes(e.type))?.t ?? null;
  const opened = (before) => new Set(of('open_material').filter((e) => before == null || e.t <= before).map((e) => e.id)).size;
  return {
    duration_s: ev.length ? ev[ev.length - 1].t : 0,
    materials_total: task.materials.length,
    materials_opened: opened(null),
    materials_opened_before_writing: opened(firstWrite),
    first_write_s: firstWrite,
    // The limit is read from the task's own wording ("300 to 600 words"); a task that sets none has none.
    word_limit: Number((String(task.deliverable || '').match(/(?:to|-|–|at most|up to|under)\s*(\d{2,5})\s*words/i) || [])[1]) || null,
    answer_chars: answer.length,
    answer_words: answer.trim() ? answer.trim().split(/\s+/).length : 0,
    typed_chars: sum(of('type')),
    pasted_from_outside_chars: sum(pastes.filter((e) => e.source === 'outside')),
    pasted_from_materials_chars: sum(pastes.filter((e) => e.source === 'materials')),
    taken_from_assistant_chars: sum(of('ai_insert')) + sum(pastes.filter((e) => e.source === 'assistant')),
    largest_outside_paste_chars: Math.max(0, ...pastes.filter((e) => e.source === 'outside').map((e) => Number(e.chars) || 0)),
    ai_questions: chat.length,
    first_ai_question_s: firstAsk,
    materials_opened_before_first_ai_question: firstAsk == null ? null : opened(firstAsk),
    answer_share_word_for_word_from_assistant: verbatimShare(answer, chat.map((c) => c.a)),
  };
}

// Fixed rules. needs_review means a person should look before the score is used.
export function flags(c) {
  const out = [];
  const len = Math.max(1, c.answer_chars);
  if (c.pasted_from_outside_chars / len >= 0.5) out.push({ id: 'outside_paste', needs_review: true, text: `${Math.round((c.pasted_from_outside_chars / len) * 100)}% of the answer was pasted in from outside the workspace. Where it came from cannot be seen.` });
  if (c.answer_share_word_for_word_from_assistant >= 50) out.push({ id: 'assistant_verbatim', needs_review: true, text: `${c.answer_share_word_for_word_from_assistant}% of the answer is word for word what the assistant wrote, so the answer score mostly measures the assistant.` });
  if (c.materials_opened < c.materials_total) out.push({ id: 'materials_unread', needs_review: false, text: `Opened ${c.materials_opened} of ${c.materials_total} materials.` });
  if (c.first_write_s != null && c.materials_opened_before_writing === 0) out.push({ id: 'wrote_before_reading', needs_review: false, text: 'Started writing before opening any material.' });
  if (c.word_limit && c.answer_words > c.word_limit * 1.1) out.push({ id: 'over_length', needs_review: false, text: `The answer is ${c.answer_words} words; the task asks for at most ${c.word_limit}.` });
  if (c.duration_s > 0 && c.duration_s < 480) out.push({ id: 'very_fast', needs_review: false, text: `Handed in after ${clock(c.duration_s)}.` });
  return out;
}

const what = (e, titles) => ({
  open_material: `opened ${e.id}${titles.get(e.id) ? ` "${titles.get(e.id)}"` : ''}`,
  type: `typed ${e.chars} characters`,
  paste: `pasted ${e.chars} characters from ${e.source === 'assistant' ? 'an assistant reply' : e.source === 'materials' ? 'the materials' : e.source === 'unknown' ? 'an unrecorded source' : 'outside the workspace'}`,
  ai_ask: `asked the assistant (question ${e.turn})`,
  ai_insert: `inserted ${e.chars} characters of assistant reply ${e.turn} into the answer`,
  submit: 'handed in',
}[e.type] || e.type);

export function timeline(task, events) {
  const titles = new Map(task.materials.map((m) => [m.id, m.title]));
  return numbered(events).map((e) => ({ eid: e.eid, t: e.t, type: e.type, text: what(e, titles) }));
}

const Schema = z.object({
  phases: z.array(z.object({ from: z.string(), to: z.string(), label: z.string() })),
  observations: z.array(z.object({ kind: z.enum(['strength', 'concern']), events: z.array(z.string()), text: z.string() })),
  summary: z.string(),
});

export async function reviewProcess(task, work, { ask = realAsk } = {}) {
  return span('process', { kind: 'step' }, async (rec) => {
    const c = counts(task, work);
    // No log is not the same as "opened nothing". Without a log there is nothing to count, flag or describe.
    if (!work.events.some((e) => e.type !== 'submit')) {
      rec.no_log = true;
      return { counts: c, flags: [], timeline: [], phases: [], observations: [], observations_dropped: 0, no_log: true, needs_review: false,
        summary: 'No activity log was recorded for this submission, so how the person worked could not be reviewed.' };
    }
    const f = flags(c);
    const tl = timeline(task, work.events);
    const res = await ask({
      step: 'process', schema: Schema,
      system: `You describe how someone worked on a task, from the workspace's activity log. You do not judge the person and you do not guess what the log does not show.
Every observation must list the log entries it rests on, by id (e1, e2, ...). A program checks that those ids exist; an observation without real ids is thrown away.
State only what the log shows. Do not add why it matters, what the task needed, or what the person should have done.
Use the counts exactly as given; do not recount. A "typed" entry is simply the number of characters typed since the previous autosave; do not read meaning into the size of single entries. Write "the log shows ...", never "they probably ...".`,
      user: `## Task\n${task.title}. Materials: ${task.materials.map((m) => `${m.id} ${m.title}`).join('; ')}.

## Counts (computed by a program)
${Object.entries(c).map(([k, v]) => `${k}: ${v ?? 'none'}`).join('\n')}

## Activity log
${tl.map((e) => `${e.eid} [${clock(e.t)}] ${e.text}`).join('\n') || '(empty)'}

## Questions to the assistant
${work.chat.map((x) => `turn ${x.turn} [${clock(x.t)}] ${x.q}`).join('\n') || '(none)'}

Return:
- phases: 2 to 5 stretches of the session in order, each from one log id to another, with a label of at most 4 words (for example "reading", "drafting", "checking with AI").
- observations: 3 to 6, each a strength or a concern about the way of working (reading before writing, checking, order of work, reliance on pasted text), one sentence each, with the log ids it rests on.
- summary: at most 50 words.`,
    });
    const ids = new Set(tl.map((e) => e.eid));
    const real = (o) => o.events.length > 0 && o.events.every((id) => ids.has(id));
    const observations = res.observations.filter(real);
    const phases = res.phases.filter((p) => ids.has(p.from) && ids.has(p.to));
    rec.observations = { given: res.observations.length, kept: observations.length };
    return {
      counts: c, flags: f, timeline: tl, phases, observations,
      observations_dropped: res.observations.length - observations.length,
      summary: res.summary,
      needs_review: f.some((x) => x.needs_review),
    };
  });
}
