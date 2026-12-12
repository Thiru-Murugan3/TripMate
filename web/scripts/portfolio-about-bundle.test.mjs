import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildAboutBundle } from './build-about-bundle.mjs';

const out = mkdtempSync(join(tmpdir(), 'about-bundle-'));
buildAboutBundle(out);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

test('the bundle has the page and every file it loads, at the root', () => {
  for (const f of ['index.html', 'js/hero3d.mjs', 'js/motion.mjs', 'js/india-points.mjs', 'vendor/gsap.min.js', 'vendor/ScrollTrigger.min.js', 'vendor/three-hero.min.js', 'data/places.json', 'img/hero.jpg', 'img/munnar.jpg']) {
    assert.ok(existsSync(join(out, f)), f);
  }
});

test('no /portfolio/ absolute path is left in the page, so it works from about.suttru.in/', () => {
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.equal(html.includes('/portfolio/'), false);
  assert.match(html, /src="\.\/vendor\/gsap\.min\.js"/);
  assert.match(html, /from '\.\/js\/hero3d\.mjs'/);
  assert.match(html, /import\('\.\/vendor\/three-hero\.min\.js'\)/);
  assert.match(html, /fetch\('\.\/data\/places\.json'\)/);
  assert.match(html, /url\("\.\/img\/hero\.jpg"\)/);
});

test('only the page folder is bundled, with no stray files', () => {
  const files = walk(out).map((f) => f.slice(out.length + 1).replace(/\\/g, '/'));
  assert.ok(files.every((f) => /^(index\.html|js\/|vendor\/|data\/|img\/)/.test(f)), files.join(', '));
});
