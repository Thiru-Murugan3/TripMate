import test from 'node:test';
import assert from 'node:assert/strict';
import { initMotion, CONTENT_SELECTOR } from '../public/portfolio/js/motion.mjs';

function fakeEl() {
  const listeners = [];
  return {
    listeners,
    addEventListener: (t, fn) => listeners.push([t, fn]),
    removeEventListener: (t, fn) => { const i = listeners.findIndex(([a, b]) => a === t && b === fn); if (i >= 0) listeners.splice(i, 1); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 }),
  };
}

function setup(map = {}, opts = {}) {
  const calls = [], kills = [], classes = [];
  const made = [];
  const mk = (method) => (...args) => {
    calls.push([method, ...args]);
    const tween = { kill: () => kills.push(tween), scrollTrigger: { kill: () => kills.push('st') } };
    made.push(tween);
    return tween;
  };
  const gsap = { registerPlugin: (p) => calls.push(['registerPlugin', p]), from: mk('from'), to: mk('to'), fromTo: mk('fromTo'), set: mk('set'), quickTo: () => () => {} };
  const ScrollTrigger = { name: 'ST' };
  const root = {
    documentElement: { classList: { add: (c) => classes.push(c) } },
    querySelectorAll: (sel) => map[sel] || [],
    querySelector: (sel) => (map[sel] || [])[0] || null,
  };
  return { calls, kills, classes, made, gsap, ScrollTrigger, root, deps: { gsap, ScrollTrigger, root, reduced: false, fine: true, ...opts } };
}

test('reduced motion: nothing is animated, no class is added, nothing is hidden', () => {
  const s = setup({ '.hero-inner > *': [fakeEl()] }, { reduced: true });
  const m = initMotion({ ...s.deps, reduced: true });
  assert.deepEqual(s.calls, []);
  assert.deepEqual(s.classes, []);
  assert.doesNotThrow(() => m.killAll());
});

test('missing libraries: nothing is hidden and nothing throws', () => {
  const s = setup({ '.hero-inner > *': [fakeEl()] });
  for (const bad of [{ gsap: undefined }, { ScrollTrigger: undefined }]) {
    const m = initMotion({ ...s.deps, ...bad });
    assert.deepEqual(s.classes, []);
    assert.doesNotThrow(() => m.killAll());
  }
});

test('motion on: registers ScrollTrigger and adds motion-ready; the hero text is left to the page CSS', () => {
  const kids = [fakeEl(), fakeEl()];
  const s = setup({ '.hero-inner > *': kids });
  initMotion(s.deps);
  assert.deepEqual(s.calls[0], ['registerPlugin', s.ScrollTrigger]);
  assert.deepEqual(s.classes, ['motion-ready']);
  assert.equal(s.calls.some((c) => Array.isArray(c[1]) && c[1].includes(kids[0])), false, 'hero must not be hidden and replayed by GSAP');
});

test('journey steps and photos are revealed on scroll', () => {
  const steps = [fakeEl(), fakeEl()], photos = [fakeEl(), fakeEl(), fakeEl()];
  const s = setup({ '.steps li': steps, '.photos figure': photos });
  initMotion(s.deps);
  assert.ok(s.calls.some((c) => c[1] === steps[0] && c[2].scrollTrigger), 'step 1 has a scroll trigger');
  assert.equal(s.calls.filter((c) => photos.includes(c[1]) && c[2].scrollTrigger && c[2].scrollTrigger.scrub).length, 3);
});

test('magnetic buttons only on pointer-fine devices, and killAll removes their listeners', () => {
  const btn = fakeEl();
  const fine = setup({ '.btn-primary': [btn] });
  const m = initMotion(fine.deps);
  assert.ok(btn.listeners.length >= 2);
  m.killAll();
  assert.equal(btn.listeners.length, 0);

  const touch = fakeEl();
  initMotion(setup({ '.btn-primary': [touch] }, { fine: false }).deps);
  assert.equal(touch.listeners.length, 0);
});

test('switching tabs cross-fades the shown panel', async () => {
  const tabs = fakeEl();
  const panel = fakeEl();
  const s = setup({ '#tabs': [tabs], '#panels .panel:not([hidden])': [panel] });
  initMotion(s.deps);
  const click = tabs.listeners.find(([t]) => t === 'click')[1];
  click({});
  await new Promise((r) => setTimeout(r, 10));
  const fade = s.calls.find((c) => c[0] === 'fromTo' && c[1] === panel);
  assert.ok(fade, 'panel faded in');
  assert.equal(fade[2].opacity, 0);
});

test('an empty page does not throw, and killAll kills every tween it made', () => {
  const s = setup({ '.hero-inner > *': [fakeEl()], '.steps li': [fakeEl()] });
  const m = initMotion(s.deps);
  const made = s.made.length;
  assert.ok(made > 0);
  m.killAll();
  assert.equal(s.kills.filter((k) => k !== 'st').length, made);
  assert.doesNotThrow(() => initMotion(setup().deps));
});

test('content blocks already on screen are not hidden and replayed; ones below the fold are revealed', () => {
  const visible = { ...fakeEl(), getBoundingClientRect: () => ({ top: 100, left: 0, width: 10, height: 10 }) };
  const below = { ...fakeEl(), getBoundingClientRect: () => ({ top: 3000, left: 0, width: 10, height: 10 }) };
  const s = setup({ [CONTENT_SELECTOR]: [visible, below] });
  initMotion(s.deps);
  assert.equal(s.calls.some((c) => c[1] === visible), false);
  assert.ok(s.calls.some((c) => c[1] === below && c[2].scrollTrigger));
});

test('the content selector covers sections that are themselves .wrap as well as nested .wrap', () => {
  assert.ok(CONTENT_SELECTOR.includes('section.wrap > *'));
  assert.ok(CONTENT_SELECTOR.includes('section .wrap > *'));
  assert.ok(CONTENT_SELECTOR.includes('.reveal'));
});
