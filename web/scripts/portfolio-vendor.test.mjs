import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'portfolio');
const vendor = join(root, 'vendor');

test('vendor folder has the GSAP, ScrollTrigger and Three.js hero builds', () => {
  for (const f of ['gsap.min.js', 'ScrollTrigger.min.js', 'three-hero.min.js']) {
    assert.ok(existsSync(join(vendor, f)), `${f} is missing`);
    assert.ok(statSync(join(vendor, f)).size > 1000, `${f} looks empty`);
  }
});

test('the Three.js build is self-contained and small enough for a landing page', () => {
  const file = join(vendor, 'three-hero.min.js');
  const text = readFileSync(file, 'utf8');
  assert.ok(!/\bfrom\s*["']\.{1,2}\//.test(text), 'three-hero.min.js must not import sibling files');
  assert.ok(statSync(file).size < 600 * 1024, 'three-hero.min.js should stay under 600 KB');
  assert.match(text, /export\s*\{/, 'three-hero.min.js must be an ES module with exports');
});

test('index.html loads no script from a remote host', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.equal(/<script[^>]+src=["']https?:/i.test(html), false);
});
