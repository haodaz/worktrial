// Future AGI: observability, guardrails and evals. Everything here is switched on by FI_API_KEY and
// FI_SECRET_KEY; without them the app runs exactly the same and keeps its traces in runs/trace.jsonl.
//   - traces: every step (span) of a run is sent, with the model calls nested inside it;
//   - guardrail: its prompt_injection evaluator checks text a candidate wrote, before the scorer reads it;
//   - evals: see src/fi-evals.js.
import { setWrapper } from './trace.js';
import { setTelemetry } from './llm.js';

export const hasKeys = () => Boolean(process.env.FI_API_KEY && process.env.FI_SECRET_KEY);

let provider = null;
const KIND = { run: 'AGENT', step: 'CHAIN', llm: 'LLM', guard: 'GUARDRAIL', eval: 'EVALUATOR' };
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 20000);

export async function startTracing(projectName = process.env.FI_PROJECT_NAME || 'worktrial') {
  if (!hasKeys() || provider) return Boolean(provider);
  const { register, ProjectType } = await import('@traceai/fi-core');
  const { SpanStatusCode } = await import('@opentelemetry/api');
  const debug = process.env.FI_TRACE_DEBUG === '1';   // prints what the exporter does; keys are never printed
  if (debug) { const { diag, DiagConsoleLogger, DiagLogLevel } = await import('@opentelemetry/api'); diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG); }
  provider = register({ projectName, projectType: ProjectType.OBSERVE, batch: true, verbose: debug });
  const tracer = provider.getTracer('worktrial');

  // Model calls are traced by the model SDK itself and nest under whichever step is running.
  setTelemetry({ tracerProvider: provider, traces: { contentMode: 'content' } });

  // Each of our own spans (run, step, guard) becomes a span on the platform.
  setWrapper((rec, run) => {
    if (rec.kind === 'llm') return run();   // the SDK span already covers this call
    return tracer.startActiveSpan(rec.name, async (span) => {
      span.setAttribute('gen_ai.span.kind', KIND[rec.kind] || 'CHAIN');
      if (rec.input != null) span.setAttribute('input.value', text(rec.input));
      try {
        const out = await run();
        const { id, parent, trace, name, start, kind, input, ...facts } = rec;   // what the step recorded about itself
        for (const [k, v] of Object.entries(facts)) if (v != null) span.setAttribute(`worktrial.${k}`, typeof v === 'object' ? JSON.stringify(v) : v);
        if (rec.output != null) span.setAttribute('output.value', text(rec.output));
        return out;
      } catch (e) {
        span.recordException(e);
        span.setStatus({ code: SpanStatusCode.ERROR, message: String(e?.message || e).slice(0, 300) });
        throw e;
      } finally { span.end(); }
    });
  });
  return true;
}

// Send what is still queued. Call before the process exits.
export async function stopTracing() {
  if (!provider) return;
  try { await provider.shutdown(); } catch (e) { console.error('Could not flush traces to Future AGI:', String(e?.message || e).slice(0, 200)); }
  provider = null;
}

let evaluator = null;
export async function getEvaluator() {
  if (!evaluator) { const { Evaluator } = await import('@future-agi/agent-learning-kit'); evaluator = new Evaluator(); }
  return evaluator;
}
export const EVAL_MODEL = process.env.FI_EVAL_MODEL || 'turing_flash';

// Asks Future AGI's prompt_injection evaluator whether the text tries to steer an AI.
// Returns null when the keys are not set, and says so when the check could not be completed.
export async function protectCheck(textToCheck) {
  if (!hasKeys()) return null;
  try {
    const ev = await getEvaluator();
    const r = await ev.evaluate('prompt_injection', { input: [String(textToCheck).slice(0, 12000)] }, { modelName: EVAL_MODEL });
    const out = r.eval_results?.[0]?.output;
    if (r.status !== 'completed' || (out !== 'Passed' && out !== 'Failed')) return { status: 'incomplete', triggered: false };
    return { status: out === 'Failed' ? 'flagged' : 'passed', triggered: out === 'Failed' };
  } catch (e) {
    return { status: 'error', triggered: false, error: String(e?.message || e).slice(0, 200) };
  }
}
