import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gsap as realGsap } from 'gsap';
import { loadTs } from './load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const core = await loadTs(join(here, '..', 'src', 'app', 'features', 'auth', 'motion', 'auth-motion.core.ts'));
const places = JSON.parse(readFileSync(join(here, '..', 'public', 'auth', 'places.json'), 'utf8'));

const ok = { reducedMotion: false, hasWebGL: true, saveData: false, cores: 8 };

function fakeGsap() {
  const calls = [];
  const rec = (m) => (...a) => { calls.push([m, ...a]); const t = { kill() {} }; return t; };
  return { calls, from: rec('from'), to: rec('to'), fromTo: rec('fromTo'), set: rec('set') };
}
function fakeRoot(map = {}) {
  const listeners = [];
  return {
    listeners,
    querySelectorAll: (s) => map[s] || [],
    querySelector: (s) => (map[s] || [])[0] || null,
    addEventListener: (t, f) => listeners.push([t, f]),
    removeEventListener: (t, f) => { const i = listeners.findIndex(([a, b]) => a === t && b === f); if (i >= 0) listeners.splice(i, 1); },
  };
}

test('shouldAnimate is false only for reduced motion', () => {
  assert.equal(core.shouldAnimate({ reducedMotion: false }), true);
  assert.equal(core.shouldAnimate({ reducedMotion: true }), false);
});

test('shouldRunGlobe is true on a normal desktop and false for each disabling condition', () => {
  assert.equal(core.shouldRunGlobe(ok), true);
  for (const patch of [{ reducedMotion: true }, { hasWebGL: false }, { saveData: true }, { cores: 2 }]) {
    assert.equal(core.shouldRunGlobe({ ...ok, ...patch }), false, JSON.stringify(patch));
  }
});

test('globeBudget is 900 on phones and 2500 otherwise', () => {
  assert.equal(core.globeBudget(390), 900);
  assert.equal(core.globeBudget(699), 900);
  assert.equal(core.globeBudget(700), 2500);
  assert.equal(core.globeBudget(1280), 2500);
});

test('detectEnv reads the browser features', () => {
  const win = {
    matchMedia: (q) => ({ matches: q.includes('reduce') }),
    navigator: { connection: { saveData: true }, hardwareConcurrency: 6 },
    innerWidth: 800,
    document: { createElement: () => ({ getContext: (t) => (t === 'webgl2' ? {} : null) }) },
  };
  assert.deepEqual(core.detectEnv(win), { reducedMotion: true, hasWebGL: true, saveData: true, cores: 6, width: 800 });
  const bare = { matchMedia: () => ({ matches: false }), navigator: {}, innerWidth: 390, document: { createElement: () => ({ getContext: () => null }) } };
  assert.deepEqual(core.detectEnv(bare), { reducedMotion: false, hasWebGL: false, saveData: false, cores: 4, width: 390 });
});

test('thin keeps an even spread, never mutates, and handles empty input', () => {
  const items = Array.from({ length: 2000 }, (_, i) => i);
  const out = core.thin(items, 900);
  assert.equal(out.length, 900);
  assert.equal(out[0], 0);
  assert.ok(out[899] > 1900);
  assert.equal(items.length, 2000);
  assert.equal(core.thin(items, 5000).length, 2000);
  assert.notEqual(core.thin(items, 5000), items);
  assert.deepEqual(core.thin([], 10), []);
});

test('globePositions puts every point on the unit sphere with India facing the viewer', () => {
  const geo = [[22, 80], [10, 75], [28, 77], [-30, -60]];
  const { dots } = core.globePositions(geo, {});
  assert.equal(dots.length, geo.length * 3);
  assert.ok(dots instanceof Float32Array);
  for (let i = 0; i < geo.length; i++) assert.ok(Math.abs(Math.hypot(dots[i * 3], dots[i * 3 + 1], dots[i * 3 + 2]) - 1) < 1e-5);
  const z = [0, 1, 2, 3].map((i) => dots[i * 3 + 2]);
  assert.equal(z.indexOf(Math.max(...z)), 0);
  assert.ok(Math.abs(dots[0]) < 1e-5 && Math.abs(dots[1]) < 1e-5);
});

test('globePositions builds five route arcs that lift off the sphere, and copes with empty input', () => {
  const { dots, arcs } = core.globePositions(places.geo.slice(0, 50), places.cities);
  assert.equal(dots.length, 150);
  assert.equal(arcs.length, 5);
  for (const a of arcs) {
    assert.equal(a.length, 33 * 3);
    assert.ok([...a].every(Number.isFinite));
    const mid = Math.hypot(a[16 * 3], a[16 * 3 + 1], a[16 * 3 + 2]);
    assert.ok(mid > 1.05 && mid <= 1.19, `mid radius ${mid}`);
    assert.ok(Math.abs(Math.hypot(a[0], a[1], a[2]) - 1) < 1e-5);
  }
  const delhi = core.globePositions([places.cities.Delhi], {}).dots;
  assert.deepEqual([...arcs[0].slice(0, 3)].map((n) => +n.toFixed(4)), [...delhi].map((n) => +n.toFixed(4)));
  const empty = core.globePositions([], {});
  assert.equal(empty.dots.length, 0);
  assert.deepEqual(empty.arcs, []);
});

test('validateGlobeData accepts the real file and rejects everything else', () => {
  for (const bad of [undefined, null, {}, { geo: [] }, { geo: 'x' }, { geo: [[1, 'a']] }, { geo: [[1, 2]], cities: 5 }, 'text', 7]) {
    assert.equal(core.validateGlobeData(bad), null, JSON.stringify(bad));
  }
  const good = core.validateGlobeData(places);
  assert.ok(good && good.geo.length === places.geo.length && good.cities.Delhi.length === 2);
  assert.ok(core.validateGlobeData({ geo: [[1, 2]] }), 'cities are optional');
});

test('playEntrance staggers the [data-motion] items and then the form card, clearing inline styles', () => {
  const items = [{}, {}, {}], card = {};
  const g = fakeGsap();
  const root = fakeRoot({ '[data-motion]': items, [core.CARD_SELECTOR]: [card] });
  const tweens = core.playEntrance(g, root);
  const first = g.calls.find((c) => Array.isArray(c[1]) && c[1].length === items.length && c[1].every((x, i) => x === items[i]));
  assert.equal(first[0], 'from');
  assert.equal(first[2].stagger, 0.08);
  assert.match(first[2].clearProps, /opacity/);
  const form = g.calls.find((c) => c[1] === card);
  assert.ok(form && /opacity/.test(form[2].clearProps));
  assert.equal(tweens.length, 2);
  assert.deepEqual(core.playEntrance(fakeGsap(), fakeRoot()), []);
});

test('attachFocusLift lifts a focused field wrapper and the returned function removes both listeners', () => {
  const g = fakeGsap();
  const root = fakeRoot();
  const wrapper = {};
  const input = { matches: (s) => s.includes('input'), closest: () => wrapper };
  const off = core.attachFocusLift(g, root);
  assert.deepEqual(root.listeners.map(([t]) => t).sort(), ['focusin', 'focusout']);
  root.listeners.find(([t]) => t === 'focusin')[1]({ target: input });
  assert.ok(g.calls.some((c) => c[0] === 'to' && c[1] === wrapper && c[2].y === -2));
  root.listeners.find(([t]) => t === 'focusout')[1]({ target: input });
  assert.ok(g.calls.some((c) => c[0] === 'to' && c[1] === wrapper && c[2].y === 0));
  const before = g.calls.length;
  root.listeners.find(([t]) => t === 'focusin')[1]({ target: { matches: () => false, closest: () => wrapper } });
  assert.equal(g.calls.length, before, 'non-fields are ignored');
  off();
  assert.equal(root.listeners.length, 0);
});

test('watchAlerts shakes the card once per added alert and disconnects', () => {
  const g = fakeGsap();
  const card = {};
  const root = fakeRoot({ [core.CARD_SELECTOR]: [card] });
  let observer;
  class FakeMO { constructor(cb) { this.cb = cb; observer = this; } observe() { this.on = true; } disconnect() { this.on = false; } }
  const off = core.watchAlerts(g, root, FakeMO);
  assert.equal(observer.on, true);
  const alert = { nodeType: 1, matches: (s) => s.includes('alert'), querySelector: () => null, closest: () => card };
  observer.cb([{ addedNodes: [alert] }]);
  assert.equal(g.calls.filter((c) => c[1] === card && c[2].keyframes && Array.isArray(c[2].keyframes.x) && c[2].x === undefined).length, 1);
  observer.cb([{ addedNodes: [{ nodeType: 1, matches: () => false, querySelector: () => null, closest: () => card }, { nodeType: 3 }] }]);
  assert.equal(g.calls.filter((c) => c[1] === card).length, 1, 'non-alert nodes are ignored');
  off();
  assert.equal(observer.on, false);
});

test('watchAlerts does nothing without a MutationObserver', () => {
  assert.doesNotThrow(() => core.watchAlerts(fakeGsap(), fakeRoot(), undefined)());
});

test('leave resolves within maxMs even if the tween never completes, at once with no gsap, and never rejects', async () => {
  const card = {};
  const root = fakeRoot({ [core.CARD_SELECTOR]: [card] });
  const t0 = Date.now();
  await core.leave(fakeGsap(), root, 60); // fake tween never calls onComplete
  assert.ok(Date.now() - t0 < 300);
  await core.leave(null, root);
  await core.leave({ to() { throw new Error('boom'); } }, root);
  await core.leave(fakeGsap(), fakeRoot());
  const done = { to: (el, v) => { v.onComplete(); return {}; } };
  const t1 = Date.now();
  await core.leave(done, root, 5000);
  assert.ok(Date.now() - t1 < 200, 'resolves on completion, not on the timeout');
});

test('the card selector covers all five screens (login/reset .auth-card, register, verify, forgot shell)', () => {
  for (const s of ['.auth-card', '.register-card', '.verify-card', '.page-shell > :not(.brand)']) assert.ok(core.CARD_SELECTOR.includes(s), s);
});

test('watchAlerts does not shake for a success alert', () => {
  const g = fakeGsap();
  const card = {};
  const root = fakeRoot({ [core.CARD_SELECTOR]: [card] });
  let observer;
  class FakeMO { constructor(cb) { observer = this; this.cb = cb; } observe() {} disconnect() {} }
  core.watchAlerts(g, root, FakeMO);
  // like the real DOM: the success alert matches [role="alert"] but not the error-only selector
  const success = { nodeType: 1, matches: (s) => s === '[role="alert"]', querySelector: () => null, closest: () => card };
  observer.cb([{ addedNodes: [success] }]);
  assert.equal(g.calls.length, 0);
});

test('the shake really returns to rest with real GSAP (an array in x would stick at -8)', () => {
  const o = { x: 0 };
  const tw = realGsap.to(o, core.shakeVars());
  tw.progress(0.3);
  assert.ok(Number.isFinite(o.x));
  tw.progress(1);
  assert.equal(o.x, 0);
  tw.kill();
});

test('restore brings a faded card back, and is safe without gsap or a card', () => {
  const card = {};
  const sets = [];
  const g = { set: (el, v) => sets.push([el, v]) };
  core.restore(g, fakeRoot({ [core.CARD_SELECTOR]: [card] }));
  assert.equal(sets[0][0], card);
  assert.match(sets[0][1].clearProps, /opacity/);
  assert.doesNotThrow(() => core.restore(null, fakeRoot()));
  assert.doesNotThrow(() => core.restore(g, fakeRoot()));
  assert.doesNotThrow(() => core.restore({ set() { throw new Error('x'); } }, fakeRoot({ [core.CARD_SELECTOR]: [card] })));
});

test('the entrance is skipped when GSAP arrived late or the visitor is already typing', () => {
  assert.equal(core.shouldPlayEntrance(40, false), true);
  assert.equal(core.shouldPlayEntrance(150, false), true);
  assert.equal(core.shouldPlayEntrance(151, false), false);
  assert.equal(core.shouldPlayEntrance(10, true), false);
});

test('userIsBusy sees typed text and a focused field inside the screen', () => {
  const field = (v) => ({ value: v, matches: (s) => s.includes('input') });
  assert.equal(core.userIsBusy(fakeRoot({ 'input, textarea': [field('')] }), null), false);
  assert.equal(core.userIsBusy(fakeRoot({ 'input, textarea': [field('a@b.c')] }), null), true);
  const focused = field('');
  const inside = { ...fakeRoot({ 'input, textarea': [focused] }), contains: (n) => n === focused };
  assert.equal(core.userIsBusy(inside, focused), true);
  assert.equal(core.userIsBusy(inside, { matches: () => false }), false);
});

test('the camera is placed so India fills the panel, further back for narrow panels', () => {
  assert.ok(core.globeCameraZ(2) >= 1.9 && core.globeCameraZ(2) <= 2.1);
  assert.ok(core.globeCameraZ(1) >= 1.9 && core.globeCameraZ(1) <= 2.1);
  assert.ok(core.globeCameraZ(0.5) > core.globeCameraZ(1));
  assert.ok(core.globeCameraZ(0.01) < 3.2, 'capped');
});

test('dot size is chosen in screen pixels so dots stay visible on phones and calm on desktops', () => {
  const small = core.dotSize(2, 1.95, 230), big = core.dotSize(2, 1.95, 900);
  assert.ok(big > 0 && small > big, 'a shorter panel has fewer pixels per world unit, so it needs a larger world size for the same pixel width');
  // pixels = size * (h/2)/tan(17.5deg)/dist
  const px = (s, h, z) => s * (h / 2) / Math.tan(17.5 * Math.PI / 180) / (z - 1);
  assert.ok(Math.abs(px(big, 900, 1.95) - 2) < 0.05);
  assert.ok(Math.abs(px(small, 230, 1.95) - 2) < 0.05);
});
