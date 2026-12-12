import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectIndia, samplePoints, CITIES } from '../public/portfolio/js/india-points.mjs';

const portfolio = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'portfolio');

// small deterministic generator so the tests never flake
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('projectIndia keeps India inside [-1, 1] and centres the map on 21.5N 83E', () => {
  for (const [lat, lon] of [[6, 68], [37.5, 98], [6, 98], [37.5, 68]]) {
    const [x, y] = projectIndia(lat, lon);
    assert.ok(x >= -1 && x <= 1 && y >= -1 && y <= 1, `${lat},${lon} -> ${x},${y}`);
  }
  assert.deepEqual(projectIndia(21.5, 83).map(Math.abs), [0, 0]);
});

test('projectIndia puts north above south and east right of west', () => {
  assert.ok(projectIndia(30, 80)[1] > projectIndia(10, 80)[1]);
  assert.ok(projectIndia(20, 90)[0] > projectIndia(20, 75)[0]);
});

test('samplePoints caps the count, is deterministic and drops places outside India', () => {
  const r = rng(7);
  const rows = Array.from({ length: 10000 }, () => ({ lat: 6 + r() * 31.5, lon: 68 + r() * 30 }));
  rows.push({ lat: 51.5, lon: -0.12 }, { lat: Number.NaN, lon: 80 });
  const a = samplePoints(rows, 500), b = samplePoints(rows, 500);
  assert.ok(a.length > 0 && a.length <= 500);
  assert.deepEqual(a, b);
  assert.ok(a.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1 && Math.abs(y) <= 1));
});

test('samplePoints keeps one point per 0.12 degree cell', () => {
  const rows = [{ lat: 10.0, lon: 77.0 }, { lat: 10.02, lon: 77.01 }, { lat: 10.05, lon: 77.03 }, { lat: 20, lon: 80 }]; // the first three share one cell
  assert.equal(samplePoints(rows, 100).length, 2);
});

test('samplePoints handles no input', () => {
  assert.deepEqual(samplePoints([], 100), []);
});

test('places.json carries 2,000-2,600 sampled points and the six route cities', () => {
  const file = join(portfolio, 'data', 'places.json');
  assert.ok(existsSync(file), 'run: node scripts/build-portfolio-points.mjs');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(data.points.length >= 2000 && data.points.length <= 2600, `points: ${data.points.length}`);
  assert.ok(data.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1 && Math.abs(y) <= 1));
  for (const city of ['Delhi', 'Jaipur', 'Mumbai', 'Goa', 'Kochi', 'Chennai']) assert.ok(Array.isArray(data.cities[city]), city);
  assert.deepEqual(Object.keys(CITIES), ['Delhi', 'Jaipur', 'Mumbai', 'Goa', 'Kochi', 'Chennai']);
});
