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
