// The only file that talks to a model. Every call goes through ask(), and every call is a span.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { span } from './trace.js';

const MODEL = process.env.WORKTRIAL_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.WORKTRIAL_EFFORT || 'medium';

let client;
let telemetry = null;   // set by futureagi.js when tracing to a platform is switched on
export function setTelemetry(t) { telemetry = t; client = undefined; }
const getClient = () => (client ??= new Anthropic(telemetry ? { openTelemetry: telemetry } : {}));

/**
 * One model call.
 *   step    short name of the step, used in traces ("task", "score", "rescore", "baseline")
 *   schema  a zod schema: the reply is guaranteed to match it. Leave out for plain text.
 * Returns the parsed object (with schema) or the text (without).
 */
export async function ask({ step, system, user, schema, maxTokens = 16000 }) {
  return span(`llm.${step}`, { kind: 'llm', model: MODEL, input: { system, user } }, async (rec) => {
    const params = {
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: EFFORT, ...(schema ? { format: zodOutputFormat(schema) } : {}) },
    };
    const res = schema ? await getClient().messages.parse(params) : await getClient().messages.create(params);
    rec.usage = { input: res.usage?.input_tokens, output: res.usage?.output_tokens };
    if (res.stop_reason === 'refusal') throw new Error(`The model declined the "${step}" step.`);
    if (res.stop_reason === 'max_tokens') throw new Error(`The "${step}" reply was cut off at ${maxTokens} tokens.`);
    const out = schema ? res.parsed_output : res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (out == null || out === '') throw new Error(`The "${step}" step returned nothing usable.`);
    rec.output = out;
    return out;
  });
}

// Turn an API failure into one plain sentence for the command line.
export function explain(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'The model key was rejected. Check ANTHROPIC_API_KEY in .env.';
  if (e instanceof Anthropic.RateLimitError) return 'The model is rate limited right now. Wait a minute and run it again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the model. Check the network connection.';
  if (e instanceof Anthropic.APIError) return `The model API returned an error (${e.status}): ${e.message}`;
  if (/api[_ ]?key|authToken|credentials/i.test(String(e?.message))) return 'No model key found. Copy .env.example to .env and fill in ANTHROPIC_API_KEY.';
  return String(e?.message || e);
}

/**
 * A conversation in which the model may call tools. The loop is ours: the model asks for a tool,
 * run(name, input) executes it here and the result goes back, until the model answers in words.
 *   tools   [{ name, description, input_schema }]
 *   run     async (name, input) => any JSON-able result (or throws; the error text goes back to the model)
 * Returns { text, messages } where messages is the full history to store for the next turn.
 */
export async function converse({ step, system, messages, tools, run, maxTurns = 8 }) {
  const history = [...messages];
  for (let turn = 1; turn <= maxTurns; turn++) {
    const res = await span(`llm.${step}`, { kind: 'llm', model: MODEL, turn }, async (rec) => {
      const r = await getClient().messages.create({ model: MODEL, max_tokens: 8000, system, tools, messages: history, output_config: { effort: EFFORT } });
      rec.usage = { input: r.usage?.input_tokens, output: r.usage?.output_tokens };
      rec.stop = r.stop_reason;
      return r;
    });
    if (res.stop_reason === 'refusal') throw new Error('The model declined to answer.');
    history.push({ role: 'assistant', content: res.content });
    const calls = res.content.filter((b) => b.type === 'tool_use');
    if (res.stop_reason === 'pause_turn') continue;
    if (!calls.length) return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim(), messages: history };
    const results = [];
    for (const c of calls) {
      let content, failed = false;
      try { content = JSON.stringify(await span(`tool.${c.name}`, { kind: 'step', input: c.input }, () => run(c.name, c.input))); }
      catch (e) { content = String(e?.message || e).slice(0, 400); failed = true; }
      results.push({ type: 'tool_result', tool_use_id: c.id, content, ...(failed ? { is_error: true } : {}) });
    }
    history.push({ role: 'user', content: results });   // all results in one message
  }
  throw new Error('The assistant used too many steps without answering. Try a narrower request.');
}
