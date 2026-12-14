import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTs } from './load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const core = await loadTs(join(here, '..', 'src', 'app', 'shared', 'motion', 'motion.core.ts'));

function fakeGsap() {
  const calls = [];
  const rec = (m) => (...a) => {
    const t = { kill() {} };
    calls.push([m, ...a]);
    const vars = a[a.length - 1] || {};
    if (m === 'to' || m === 'fromTo') t.vars = vars;
    return t;
  };
  return { calls, from: rec('from'), to: rec('to'), fromTo: rec('fromTo'), set: rec('set') };
}
// element double: matches() answers from a class set; closest() answers excluded ancestry
function el(classes = [], tag = 'div', excluded = false) {
  return {
    tag, classes, excluded,
    matches(sel) { return sel.split(',').map((s) => s.trim()).some((s) => s === tag || classes.some((c) => s === '.' + c)); },
    closest(sel) { return excluded ? {} : null; },
  };
}

test('revealTargets skips excluded and already-seen', () => {
  const seen = new WeakSet();
  const ok = el(['card']);
  const auth = el(['card'], 'div', true);
  assert.deepEqual(core.revealTargets([ok, auth], seen), [ok]);
  assert.deepEqual(core.revealTargets([ok], seen), []);
});

test('revealTargets caps at 24', () => {
  const many = Array.from({ length: 40 }, () => el(['card']));
  assert.equal(core.revealTargets(many, new WeakSet()).length, 24);
});

test('playReveal returns null for empty', () => {
  assert.equal(core.playReveal(fakeGsap(), []), null);
});

test('playReveal passes clearProps and a capped stagger', () => {
  const g = fakeGsap();
  core.playReveal(g, [el(), el()]);
  const [, , from, to] = g.calls[0];
  assert.equal(g.calls[0][0], 'fromTo');
  assert.equal(from.autoAlpha, 0);
  assert.match(to.clearProps, /transform/);
  assert.ok(to.stagger.amount <= 0.56);
  assert.ok(to.duration <= 0.4);
});

test('isSameScreen true for same config and params, false otherwise', () => {
  const cfg = {};
  assert.equal(core.isSameScreen({ routeConfig: cfg, params: { id: '1' } }, { routeConfig: cfg, params: { id: '1' } }), true);
  assert.equal(core.isSameScreen({ routeConfig: cfg, params: { id: '1' } }, { routeConfig: cfg, params: { id: '2' } }), false);
  assert.equal(core.isSameScreen({ routeConfig: cfg, params: {} }, { routeConfig: {}, params: {} }), false);
});

test('countUp ends with the exact text', () => {
  for (const text of ['₹12,500', '0', '-3.5%', '1,234.50']) {
    const g = fakeGsap();
    const node = { textContent: '' };
    core.countUp(g, node, text);
    const to = g.calls.find((c) => c[0] === 'to')[2];
    to.onUpdate?.();
    to.onComplete();
    assert.equal(node.textContent, text);
  }
});

test('countUp with no number sets text immediately and returns null', () => {
  const node = { textContent: '' };
  assert.equal(core.countUp(fakeGsap(), node, 'N/A'), null);
  assert.equal(node.textContent, 'N/A');
});

test('closeOverlay resolves when the tween completes', async () => {
  const g = fakeGsap();
  g.to = (t, vars) => { vars.onComplete(); return { kill() {} }; };
  await core.closeOverlay(g, el());
});

test('pressIn scales down and pressOut restores', () => {
  const g = fakeGsap();
  core.pressIn(g, el());
  core.pressOut(g, el());
  assert.equal(g.calls[0][2].scale, 0.97);
  assert.equal(g.calls[1][2].scale, 1);
});

test('shouldRunMotion is off for reduced motion, save-data and low-core devices', () => {
  const ok = { reducedMotion: false, saveData: false, cores: 8 };
  assert.equal(core.shouldRunMotion(ok), true);
  assert.equal(core.shouldRunMotion({ ...ok, reducedMotion: true }), false);
  assert.equal(core.shouldRunMotion({ ...ok, saveData: true }), false);
  assert.equal(core.shouldRunMotion({ ...ok, cores: 2 }), false);
  assert.equal(core.shouldRunMotion({ ...ok, cores: 4 }), true);
});
