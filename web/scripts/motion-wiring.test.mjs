import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(here, '..', ...p), 'utf8');
const scss = read('src', 'app', 'shared', 'styles', '_travel-motion.scss');

test('CSS entrances, stagger, press and view transitions are gone', () => {
  for (const gone of ['tm-rise', 'tm-fade', 'tm-vt-', 'view-transition', 'animation-delay', ':active { scale']) {
    assert.ok(!scss.includes(gone), `${gone} should be removed`);
  }
});

test('ambient CSS loops stay', () => {
  for (const kept of ['tm-waves', 'tm-sheen', 'tm-float', 'tm-dash', 'tm-shimmer']) {
    assert.ok(scss.includes(kept), `${kept} should stay`);
  }
});

test('AppComponent starts MotionService; gsap is a dependency', () => {
  assert.match(read('src', 'app', 'app.component.ts'), /MotionService/);
  assert.ok(JSON.parse(read('package.json')).dependencies.gsap);
});
