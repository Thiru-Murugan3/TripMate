import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const auth = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app', 'features', 'auth');
const read = (p) => readFileSync(join(auth, p), 'utf8');

test('the globe component is lazy, self-cleaning and removes itself on failure', () => {
  const c = read('motion/auth-globe.component.ts');
  assert.match(c, /selector:\s*'app-auth-globe'/);
  for (const needle of ['webglcontextlost', 'IntersectionObserver', 'ResizeObserver', 'dispose()', "import('three')", 'validateGlobeData', 'shouldRunGlobe', 'visibilitychange', 'cancelAnimationFrame', 'ngOnDestroy']) {
    assert.ok(c.includes(needle), needle);
  }
  assert.equal(/^\s*import[^;]*from\s+['"]three['"]/m.test(c), false, 'three must only be imported lazily');
  assert.match(c, /host\.remove\(\)|\.remove\(\)/, 'removes itself so the clouds and plane stay');
});

test('the globe stylesheet exists and keeps clicks and text unaffected', () => {
  assert.ok(existsSync(join(auth, 'motion/auth-globe.scss')));
  const css = read('motion/auth-globe.scss');
  assert.match(css, /pointer-events:\s*none/);
  assert.match(css, /opacity:\s*0/);
});

for (const [name, tpl, ts] of [['login', 'login/login.component.html', 'login/login.component.ts'], ['register', 'register/register.component.html', 'register/register.component.ts']]) {
  test(`${name}: the globe sits in the hero panel before the hero content, and the component imports it`, () => {
    const t = read(tpl), c = read(ts);
    const g = t.indexOf('<app-auth-globe'), h = t.indexOf('<div class="hero-content">');
    assert.ok(g > 0 && h > g, 'globe before hero-content');
    assert.ok(g > t.indexOf('class="hero-overlay"'), 'globe after the overlay');
    assert.match(c, /imports:\s*\[[^\]]*AuthGlobeComponent/);
    assert.match(c, /from ['"]\.\.\/motion\/auth-globe\.component['"]/);
  });
}
