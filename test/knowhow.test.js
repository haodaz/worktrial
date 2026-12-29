import test from 'node:test';
import assert from 'node:assert/strict';
import { library, checkLibrary, pickStandards, safeguards } from '../src/knowhow.js';
import { fakeAsk } from './fixtures.js';

test('every entry in the know-how library has an official source and a verified quote; every safeguard cites real entries', () => {
  assert.ok(library().length >= 20);
  assert.deepEqual(checkLibrary(), []);
  assert.ok(safeguards().not_done.length >= 3);
});

test('choosing standards: ids the model makes up are dropped', async () => {
  const real = library()[0].id;
  const ask = fakeAsk({ standards: [{ ids: ['ISO-00000-MADE-UP', real, real] }] });
  const out = await pickStandards({ brief: 'b', role: 'r' }, { ask });
  assert.deepEqual(out.map((e) => e.id), [real]);
});
