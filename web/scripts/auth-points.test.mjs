import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTs } from './load-ts.mjs';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'auth', 'places.json');

test('places.json has 2,000-2,600 India points, one per 0.12 degree cell', () => {
  assert.ok(existsSync(file), 'run: npm run auth:points');
  const { geo } = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(geo.length >= 2000 && geo.length <= 2600, `geo: ${geo.length}`);
  const cells = new Set();
  for (const [lat, lon] of geo) {
    assert.ok(Number.isFinite(lat) && Number.isFinite(lon));
    assert.ok(lat >= 6 && lat <= 37.5 && lon >= 68 && lon <= 98, `${lat},${lon}`);
    cells.add(Math.floor(lat / 0.12) + ':' + Math.floor(lon / 0.12));
  }
  assert.equal(cells.size, geo.length, 'two points share a cell');
});

test('places.json carries the six route cities as finite lat/lon pairs', () => {
  const { cities } = JSON.parse(readFileSync(file, 'utf8'));
  for (const c of ['Delhi', 'Jaipur', 'Mumbai', 'Goa', 'Kochi', 'Chennai']) {
    assert.ok(Array.isArray(cities[c]) && cities[c].length === 2 && cities[c].every(Number.isFinite), c);
  }
});

test('loadTs loads a TypeScript file that uses types and interfaces', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loadts-'));
  const ts = join(dir, 'fixture.ts');
  writeFileSync(ts, 'export interface P { n: number }\nexport function double(p: P): number { return p.n * 2; }\n');
  const mod = await loadTs(ts);
  assert.equal(mod.double({ n: 21 }), 42);
});
