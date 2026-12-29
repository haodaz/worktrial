// Tracing hook. Every step of a run is wrapped in span(); spans nest, and each finished
// span is appended to runs/trace.jsonl. Nothing here needs a key or a network connection.
// An exporter (for example an observability platform) can be plugged in with addExporter().
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const current = new AsyncLocalStorage();
const exporters = [];
let file = null;

export function addExporter(fn) { exporters.push(fn); }

// Where local spans are written. Pass null to switch the file off (tests do this).
export function setTraceFile(p) {
  file = p;
  if (p) mkdirSync(path.dirname(p), { recursive: true });
}

export async function span(name, attrs, fn) {
  const parent = current.getStore();
  const rec = {
    id: randomUUID().slice(0, 8),
    parent: parent?.id ?? null,
    trace: parent?.trace ?? randomUUID().slice(0, 8),
    name,
    start: new Date().toISOString(),
    ...attrs,
  };
  const t0 = performance.now();
  try {
    const out = await current.run(rec, () => fn(rec));
    rec.status = 'ok';
    return out;
  } catch (e) {
    rec.status = 'error';
    rec.error = String(e?.message || e).slice(0, 500);
    throw e;
  } finally {
    rec.ms = Math.round(performance.now() - t0);
    if (file) appendFileSync(file, JSON.stringify(rec) + '\n');
    for (const ex of exporters) { try { ex(rec); } catch { /* an exporter must never break a run */ } }
  }
}
