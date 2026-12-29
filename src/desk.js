// The recruiter's desk: a conversation with an agent that can do everything the product does.
//
// The agent reads tasks, submissions, reports and rules through tools, and it drives the screen:
// "show" opens a report, a task or the rules in the panel beside the conversation.
// Three things keep it honest:
//   1. It can only talk about things it has looked up. Every task, submission or rule it mentions is
//      written as a reference ([[s:id]], [[t:id]], [[r:ID]]); code checks each one exists and removes
//      the ones that do not.
//   2. It cannot act alone where it matters. Writing a new task (which spends money) and recording a
//      decision about a candidate both produce a card the recruiter must confirm. Nothing happens before that.
//   3. Every tool call is traced like every other step.
import { randomUUID } from 'node:crypto';
import { converse as realConverse } from './llm.js';
import { span } from './trace.js';
import { loadSession, listSessions, loadTask, listTasks, loadThread, saveThread } from './store.js';
import { library, entry, safeguards } from './knowhow.js';
import { DECISIONS } from './agent.js';

const SYSTEM = `You are the assistant at a recruiter's desk in Work Trial, a product that assesses candidates on one real piece of work instead of a CV.
You help the recruiter by looking things up with your tools and by opening them on screen. You never judge a candidate yourself: scores come only from the reports.

How to work:
- Look before you speak. Use the tools to read tasks, submissions, reports and rules. Never state a score, a quote, a flag or a rule from memory.
- Show, do not recite. When the recruiter asks about a report, a task, a list or the rules, call "show" so it opens beside the conversation, then say in two or three sentences what matters in it.
- Refer to things by reference so the recruiter can click them: [[s:SUBMISSION_ID]] for a submission, [[t:TASK_ID]] for a task, [[r:RULE_ID]] for a rule. Use only ids your tools returned. Write the reference in place of the name.
- You cannot decide for the recruiter and you cannot start costly work alone. To record a decision or to write a new task, call the "propose" tool: it puts a card in front of the recruiter, and nothing happens until they confirm. Say that you have put the card up; do not say it is done.
- If a report says a person should look before the score is used, say so first.
- Refer to a candidate by reference or as "they". Never infer gender, age or background from a name.
- Say only what the tools returned. If you add a guess of your own, mark it as a guess.
- Be brief and plain: at most about 90 words unless asked for more. No headings. If you do not know, say so.`;

const TOOLS = [
  { name: 'list_tasks', description: 'List the work tasks, with their status, the role, the standards each cites and what an AI alone scored.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_submissions', description: 'List candidates\' submissions with scores and status. Filter by task or to those waiting for the recruiter\'s decision.',
    input_schema: { type: 'object', properties: { task_id: { type: 'string' }, waiting_for_decision: { type: 'boolean' } }, additionalProperties: false } },
  { name: 'read_report', description: 'Read one submission\'s report: overall score and what it is made of, reasons a person should look, each scoring line with its checked quote and reason, unsupported figures, process flags and AI-use lines.',
    input_schema: { type: 'object', properties: { submission_id: { type: 'string' } }, required: ['submission_id'], additionalProperties: false } },
  { name: 'compare', description: 'Compare two to four submissions to the same task, line by line.',
    input_schema: { type: 'object', properties: { submission_ids: { type: 'array', items: { type: 'string' } } }, required: ['submission_ids'], additionalProperties: false } },
  { name: 'read_rules', description: 'Read the rules and professional standards behind the product\'s safeguards, and what is not done yet. Optionally filter by a word such as "age", "notice", "EU" or "lockout".',
    input_schema: { type: 'object', properties: { about: { type: 'string' } }, additionalProperties: false } },
  { name: 'show', description: 'Open something in the panel beside the conversation so the recruiter can see it. kind: report (needs a submission id), task (needs a task id), submissions, tasks, rules, school (the scorer\'s own exam record: the model alone against the model with the safeguards, and its lessons book).',
    input_schema: { type: 'object', properties: { kind: { type: 'string', enum: ['report', 'task', 'submissions', 'tasks', 'rules', 'school'] }, id: { type: 'string' } }, required: ['kind'], additionalProperties: false } },
  { name: 'propose', description: 'Put a confirmation card in front of the recruiter. action "new_task": write a new task from a company brief and a role (needs role and brief). action "decision": record the recruiter\'s decision on a submission that is waiting for one (needs submission_id and choice: advance, second_look or decline; note is optional). Nothing happens until the recruiter confirms the card.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['new_task', 'decision'] }, role: { type: 'string' }, brief: { type: 'string' }, submission_id: { type: 'string' }, choice: { type: 'string', enum: Object.keys(DECISIONS) }, note: { type: 'string' } }, required: ['action'], additionalProperties: false } },
];

const brief = (s) => {
  const r = s.report;
  return { id: s.id, candidate: s.profile?.name || 'Unnamed', task_id: s.taskId || 'sample', status: s.status, test_case: s.kind || null,
    answer: r?.result.total ?? null, working_with_ai: r?.ai_use.used ? r.ai_use.total : null, overall: r?.overall.score ?? null,
    a_person_should_look: r?.overall.needs_human_review ?? false, decision: s.decision?.choice || null };
};

function runTool(name, input, ui) {
  if (name === 'list_tasks') return listTasks().map((t) => ({ id: t.id, title: t.title || '(being written)', role: t.role || t.source?.role, status: t.status, cites: (t.standards || []).map((e) => e.id), ai_alone: t.baseline?.result?.total ?? null }));
  if (name === 'list_submissions') return listSessions().map(brief).filter((s) => (!input.task_id || s.task_id === input.task_id) && (!input.waiting_for_decision || s.status === 'awaiting_decision'));
  if (name === 'read_report') {
    const s = loadSession(input.submission_id);
    if (!s) throw new Error(`No submission with id "${input.submission_id}". Use list_submissions to find the id.`);
    if (!s.report) return { ...brief(s), note: 'No report yet.' };
    const r = s.report, line = (l) => ({ id: l.id, title: l.title, weight: l.weight, status: l.status, level: l.level, points: l.points, quote: l.quote, quote_found_in_the_work: l.quote_check === 'found', reason: l.reason, notes: l.notes });
    return { ...brief(s), made_of: r.overall.made_of, reasons_a_person_should_look: r.overall.review_reasons, removed_before_scoring: r.removed.profile_fields_never_sent,
      answer_lines: r.result.lines.map(line), answer_summary: r.result.summary,
      unsupported_figures: r.figures.filter((f) => f.verdict === 'unsupported').map((f) => ({ figure: f.figure, why: f.note })),
      process: { flags: r.process.flags.map((f) => f.text), summary: r.process.summary, no_log: Boolean(r.process.no_log) },
      working_with_ai: r.ai_use.used ? { total: r.ai_use.total, lines: r.ai_use.lines.map(line), summary: r.ai_use.summary } : { used: false },
      guardrail: r.guard ? { text_aimed_at_the_scorer: r.guard.triggered } : null, same_work_as: r.same_work_as || null };
  }
  if (name === 'compare') {
    const ss = (input.submission_ids || []).slice(0, 4).map((id) => loadSession(id));
    if (ss.some((s) => !s?.report)) throw new Error('One of those ids has no report. Use list_submissions to find ids.');
    if (new Set(ss.map((s) => s.taskId || 'sample')).size > 1) throw new Error('Those submissions answer different tasks, so they cannot be compared line by line.');
    return { submissions: ss.map(brief), lines: ss[0].report.result.lines.map((l) => ({ line: l.title, weight: l.weight, points: Object.fromEntries(ss.map((s) => [s.id, s.report.result.lines.find((x) => x.id === l.id)?.points ?? null])) })) };
  }
  if (name === 'read_rules') {
    const q = String(input.about || '').toLowerCase();
    const hit = (e) => !q || JSON.stringify([e.id, e.code, e.title, e.jurisdiction, e.scope, e.key_points]).toLowerCase().includes(q);
    const sg = safeguards();
    return { safeguards: sg.safeguards.map((s) => ({ what: s.what, rules: s.rules.map((r) => r.id) })), not_done_yet: sg.not_done,
      entries: library().filter(hit).slice(0, 12).map((e) => ({ id: e.id, code: e.code, title: e.title, jurisdiction: e.jurisdiction, status: e.status, status_note: e.status_note || undefined, key_points: e.key_points })) };
  }
  if (name === 'show') {
    if (input.kind === 'report' && !loadSession(input.id)?.report) throw new Error(`There is no report for "${input.id}".`);
    if (input.kind === 'task' && !loadTask(input.id)) throw new Error(`There is no task "${input.id}".`);
    ui.panels.push({ kind: input.kind, id: input.id || null });
    return { opened: true };
  }
  if (name === 'propose') {
    if (input.action === 'new_task') {
      const role = String(input.role || '').trim(), text = String(input.brief || '').trim();
      if (!role || text.length < 80) throw new Error('A new task needs a role and a company brief of at least a few sentences. Ask the recruiter for what is missing.');
      ui.cards.push({ id: `c-${randomUUID().slice(0, 8)}`, action: 'new_task', role, brief: text, status: 'waiting' });
    } else {
      const s = loadSession(input.submission_id);
      if (!s) throw new Error(`No submission with id "${input.submission_id}".`);
      if (s.status !== 'awaiting_decision') throw new Error(`That submission is not waiting for a decision (status: ${s.status}).`);
      if (!DECISIONS[input.choice]) throw new Error('choice must be advance, second_look or decline.');
      ui.cards.push({ id: `c-${randomUUID().slice(0, 8)}`, action: 'decision', submission_id: s.id, candidate: s.profile?.name || 'Unnamed', choice: input.choice, note: String(input.note || '').slice(0, 500), status: 'waiting' });
    }
    return { card_shown: true, nothing_has_happened_yet: true };
  }
  throw new Error(`Unknown tool ${name}`);
}

// References the agent wrote are checked against what exists. Unknown ones are taken out and counted.
export function checkReferences(text) {
  const refs = []; let removed = 0;
  const clean = String(text).replace(/\[\[(s|t|r):([^\]]+)\]\]/g, (m, kind, id) => {
    const key = id.trim();
    const found = kind === 's' ? loadSession(key) : kind === 't' ? loadTask(key) : entry(key);
    if (!found) { removed++; return '(a reference that does not exist was removed)'; }
    refs.push({ kind, id: key, label: kind === 's' ? (found.profile?.name || key) : kind === 't' ? (found.title || key) : found.code });
    return `[[${kind}:${key}]]`;
  });
  return { text: clean, refs, removed };
}

export async function chat(threadId, message, { converse = realConverse, lang = 'en' } = {}) {
  return span('desk', { kind: 'run', thread: threadId || 'new' }, async (rec) => {
    const thread = (threadId && loadThread(threadId)) || { id: `d-${randomUUID().slice(0, 8)}`, title: String(message).slice(0, 60), createdAt: new Date().toISOString(), messages: [], turns: [] };
    const ui = { panels: [], cards: [] };
    const out = await converse({ step: 'desk', system: lang === 'zh' ? `${SYSTEM}\n- Reply in Simplified Chinese. Keep references, ids, quotes from candidates and names of laws exactly as they are.` : SYSTEM, tools: TOOLS, messages: [...thread.messages, { role: 'user', content: String(message).slice(0, 8000) }], run: (name, input) => runTool(name, input, ui) });
    const checked = checkReferences(out.text);
    rec.tools = out.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((b) => b.type === 'tool_use').map((b) => b.name);
    rec.references = { kept: checked.refs.length, removed: checked.removed };
    const turn = { at: new Date().toISOString(), user: String(message), reply: checked.text, refs: checked.refs, removed_references: checked.removed, panels: ui.panels, cards: ui.cards };
    thread.messages = out.messages;
    thread.turns.push(turn);
    thread.updatedAt = turn.at;
    saveThread(thread);
    return { thread: thread.id, title: thread.title, ...turn };
  });
}

// The recruiter pressed a card. Returns what to do; the server does it.
export function settleCard(threadId, cardId, accept) {
  const thread = loadThread(threadId);
  const card = thread?.turns.flatMap((t) => t.cards).find((c) => c.id === cardId);
  if (!card) throw new Error('That card does not exist.');
  if (card.status !== 'waiting') throw new Error('That card was already answered.');
  card.status = accept ? 'confirmed' : 'dismissed';
  card.answeredAt = new Date().toISOString();
  // Tell the agent what the recruiter did, so the next turn knows.
  thread.messages.push({ role: 'user', content: `(The recruiter ${accept ? 'confirmed' : 'dismissed'} the card: ${card.action === 'new_task' ? `write a new task for "${card.role}"` : `record "${card.choice}" for submission ${card.submission_id}`}.)` }, { role: 'assistant', content: 'Noted.' });
  saveThread(thread);
  return card;
}
