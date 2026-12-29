// Vertical know-how. A library of professional standards and rules, each with its official source,
// that the rest of the product can cite but cannot invent:
//   - a scoring-guide line may rest on a standard ("this is how the job is supposed to be done");
//   - every safeguard the product applies names the rule it answers to (data/knowhow/safeguards.json).
// The model only ever chooses from this library, and code checks every id and clause it returns.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask as realAsk } from './llm.js';
import { span } from './trace.js';
import { ROOT } from './store.js';

const DIR = path.join(ROOT, 'data', 'knowhow');
let cache = null;

export function library() {
  if (cache) return cache;
  const entries = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json') && x !== 'safeguards.json').sort()) {
    const pack = JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));
    for (const e of pack.entries || []) entries.push({ ...e, pack: pack.pack || f.replace(/\.json$/, '') });
  }
  cache = entries;
  return entries;
}
export const entry = (id) => library().find((e) => e.id === id) || null;
export const safeguards = () => JSON.parse(readFileSync(path.join(DIR, 'safeguards.json'), 'utf8'));

// Problems with the library itself and with the safeguards map: used by the tests.
export function checkLibrary() {
  const problems = [];
  const seen = new Set();
  for (const e of library()) {
    if (seen.has(e.id)) problems.push(`Duplicate id ${e.id}`);
    seen.add(e.id);
    if (!/^https:\/\//.test(e.official_url || '')) problems.push(`${e.id} has no official https source`);
    if (!e.verified_quote || !e.verified_on) problems.push(`${e.id} has no verified quote or date`);
    if (!(e.key_points || []).length) problems.push(`${e.id} has no key points`);
  }
  for (const s of safeguards().safeguards) {
    for (const r of s.rules) {
      const e = entry(r.id);
      if (!e) problems.push(`Safeguard "${s.id}" cites ${r.id}, which is not in the library`);
      else if (r.clause && !e.key_points.some((k) => k.clause === r.clause)) problems.push(`Safeguard "${s.id}" cites clause ${r.clause} of ${r.id}, which is not listed`);
    }
  }
  return problems;
}

const Pick = z.object({ ids: z.array(z.string()) });

// Which standards govern the work in this role? The model picks ids from the catalogue; code keeps only real ones.
export async function pickStandards({ brief, role }, { ask = realAsk, max = 3 } = {}) {
  return span('standards', { kind: 'step' }, async (rec) => {
    const lib = library();
    const res = await ask({
      step: 'standards', schema: Pick, maxTokens: 4000,
      system: 'You choose which professional standards govern the day-to-day work of a role, from a fixed catalogue. Choose only standards a competent person in that role would be expected to apply in their own work. Rules about how hiring itself must be run belong only to roles in hiring or HR. If nothing in the catalogue fits, return an empty list. Never return an id that is not in the catalogue.',
      user: `## Role\n${role}\n\n## Company brief\n${brief}\n\n## Catalogue\n${lib.map((e) => `- ${e.id}: ${e.title} (${e.jurisdiction}). ${e.scope}${e.roles ? ` Roles: ${e.roles.join(', ')}.` : ''}`).join('\n')}\n\nReturn at most ${max} ids, most relevant first.`,
    });
    const real = [...new Set(res.ids)].filter((id) => entry(id)).slice(0, max);
    rec.proposed = res.ids.length; rec.kept = real;
    return real.map(entry);
  });
}
