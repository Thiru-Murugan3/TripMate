import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_PALETTE, shouldRun3d, pointBudget, buildPositions, detectEnv, startHero3d } from '../public/portfolio/js/hero3d.mjs';

const ok = { reducedMotion: false, hasWebGL: true, saveData: false, cores: 8, width: 1280 };

test('shouldRun3d is true on a normal desktop', () => assert.equal(shouldRun3d(ok), true));

test('shouldRun3d is false for reduced motion, no WebGL, data saver and weak devices', () => {
  for (const patch of [{ reducedMotion: true }, { hasWebGL: false }, { saveData: true }, { cores: 2 }]) {
    assert.equal(shouldRun3d({ ...ok, ...patch }), false, JSON.stringify(patch));
  }
});

test('pointBudget is 900 on phones and 2500 otherwise', () => {
  assert.equal(pointBudget(390), 900);
  assert.equal(pointBudget(699), 900);
  assert.equal(pointBudget(700), 2500);
  assert.equal(pointBudget(1280), 2500);
});

const cities = { Delhi: [0.1, 0.5], Jaipur: [0.0, 0.4], Mumbai: [-0.2, 0.0], Goa: [-0.2, -0.2], Kochi: [-0.1, -0.5], Chennai: [0.1, -0.4] };

test('buildPositions makes x,y,z triples with a small z jitter and five route arcs', () => {
  const points = Array.from({ length: 200 }, (_, i) => [(i % 20) / 20 - 0.5, Math.floor(i / 20) / 10 - 0.5]);
  const { dots, arcs } = buildPositions(points, cities);
  assert.equal(dots.length, points.length * 3);
  assert.ok(dots instanceof Float32Array);
  for (let i = 0; i < points.length; i++) {
    assert.equal(dots[i * 3], Math.fround(points[i][0]));
    assert.ok(Math.abs(dots[i * 3 + 2]) <= 0.04 + 1e-6);
  }
  assert.equal(arcs.length, 5);
  assert.deepEqual([...arcs[0].slice(0, 2)].map((n) => +n.toFixed(4)), cities.Delhi);
  assert.ok([...dots, ...arcs.flatMap((a) => [...a])].every(Number.isFinite));
});

test('buildPositions is deterministic', () => {
  const p = [[0.1, 0.2], [0.3, 0.4]];
  assert.deepEqual([...buildPositions(p, cities).dots], [...buildPositions(p, cities).dots]);
});

test('buildPositions copes with no points and no cities', () => {
  const r = buildPositions([], {});
  assert.equal(r.dots.length, 0);
  assert.deepEqual(r.arcs, []);
});

test('detectEnv reads the browser features shouldRun3d needs', () => {
  const win = {
    matchMedia: (q) => ({ matches: q.includes('reduce') }),
    navigator: { connection: { saveData: true }, hardwareConcurrency: 6 },
    innerWidth: 800,
    document: { createElement: () => ({ getContext: (t) => (t === 'webgl2' ? {} : null) }) },
  };
  assert.deepEqual(detectEnv(win), { reducedMotion: true, hasWebGL: true, saveData: true, cores: 6, width: 800 });
  const bare = { matchMedia: () => ({ matches: false }), navigator: {}, innerWidth: 390, document: { createElement: () => ({ getContext: () => null }) } };
  assert.deepEqual(detectEnv(bare), { reducedMotion: false, hasWebGL: false, saveData: false, cores: 4, width: 390 });
});

test('startHero3d falls back (onFail once, no throw) when the place data is missing or empty', () => {
  for (const data of [undefined, null, {}, { points: [] }, { points: 'nope' }]) {
    let fails = 0;
    const handle = startHero3d({}, data, { THREE: {}, onFail: () => fails++ });
    assert.equal(fails, 1, JSON.stringify(data));
    assert.doesNotThrow(() => handle.stop());
  }
});

test('startHero3d falls back when WebGL cannot start', () => {
  let fails = 0;
  const THREE = { WebGLRenderer: class { constructor() { throw new Error('no webgl'); } } };
  const handle = startHero3d({ appendChild() {}, clientWidth: 800, clientHeight: 600 }, { points: [[0, 0]], cities }, { THREE, onFail: () => fails++ });
  assert.equal(fails, 1);
  assert.doesNotThrow(() => handle.stop());
});

test('thinPoints keeps an even spread of at most max points and never mutates its input', async () => {
  const { thinPoints } = await import('../public/portfolio/js/hero3d.mjs');
  const pts = Array.from({ length: 2000 }, (_, i) => [i, i]);
  const out = thinPoints(pts, 900);
  assert.equal(out.length, 900);
  assert.equal(out[0][0], 0);
  assert.ok(out[899][0] > 1900, 'last point comes from the end of the list');
  assert.equal(pts.length, 2000);
  assert.equal(thinPoints(pts, 5000).length, 2000);
  assert.deepEqual(thinPoints([], 10), []);
});

test('the hero is dark in light and dark mode, so the palette is saffron dots and pale route lines', () => {
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
  assert.ok(lum(HERO_PALETTE.line) > 0.6, 'route lines must read on the dark hero');
  assert.ok(lum(HERO_PALETTE.dots) > 0.4);
});
