// How the person worked with the built-in AI assistant. Scored with the same machinery as the
// answer: four lines, each needing a quote, and the quote must be the candidate's own words
// (a question they asked, or a sentence of their answer). Code checks it, re-asks once, and
// holds a line for human review if the quote cannot be found.
// Someone who never opened the assistant is not scored here and loses nothing.
import { scoreLines, taskBlock, errorsBlock } from './score.js';
import { clock } from './process.js';

export const AI_USE_GUIDE = [
  { id: 'a1', title: 'Asks precise questions', weight: 25, depends_on: [],
    good_looks_like: 'Questions are specific and carry the facts the assistant needs (figures, limits, what is being decided). The task is broken into parts rather than handed over whole.' },
  { id: 'a2', title: 'Checks what the assistant says', weight: 30, depends_on: [],
    good_looks_like: 'Tests the assistant\'s figures and claims against the materials, catches what it got wrong or made up, and does not carry an unchecked number into the answer.' },
  { id: 'a3', title: 'Keeps the judgement', weight: 25, depends_on: [],
    good_looks_like: 'Uses the assistant for legwork (sums, structure, wording) and makes the key calls personally: what the data means and what to recommend.' },
  { id: 'a4', title: 'Makes the result their own', weight: 20, depends_on: [],
    good_looks_like: 'What came from the assistant is rewritten into the candidate\'s own argument and voice, not pasted in as it came.' },
];

export async function scoreAiUse(task, work, counts, { ask } = {}) {
  if (!work.chat.length) return { used: false, note: 'Did not use the assistant. Nothing to score here, and nothing lost.' };

  // Limits set by counted facts, whatever the model thinks.
  const caps = {};
  const share = counts.answer_share_word_for_word_from_assistant;
  if (share >= 50) caps.a4 = { max: 39, note: `Held in the lowest level: ${share}% of the answer is word for word what the assistant wrote (counted by a program).` };
  else if (share >= 25) caps.a4 = { max: 59, note: `Held at 59: ${share}% of the answer is word for word what the assistant wrote (counted by a program).` };

  const evidence = `### Their questions to the assistant\n${work.chat.map((c) => `Question ${c.turn}: ${c.q}`).join('\n')}\n\n### Their answer\n${work.answer}`;
  const result = await scoreLines({
    step: 'ai_use', label: 'working with AI', ask, rubric: AI_USE_GUIDE, caps,
    evidence, evidenceName: 'the candidate\'s own words',
    role: 'You assess how a candidate worked with an AI assistant while doing a hiring work task. Good use is neither avoiding the assistant nor handing it the task: it is asking well, checking, deciding, and owning the result.',
    context: `${taskBlock(task)}\n\n${errorsBlock(task)}

## What the assistant replied (for your reading only; never quote from these)
${work.chat.map((c) => `Reply ${c.turn} [${clock(c.t)}]: ${c.a}`).join('\n\n')}

## Counted by a program
Questions asked: ${counts.ai_questions}. First question at ${clock(counts.first_ai_question_s ?? 0)}, after opening ${counts.materials_opened_before_first_ai_question} of ${counts.materials_total} materials.
Characters taken from assistant replies into the answer: ${counts.taken_from_assistant_chars} (answer length ${counts.answer_chars}).
Share of the answer that is word for word from the assistant: ${share}%.`,
    summaryAsk: 'how they worked with the assistant, without a verdict on the person.',
  });
  return { used: true, ...result };
}
