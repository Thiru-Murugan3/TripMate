import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'portfolio', 'index.html'), 'utf8');

test('GSAP and ScrollTrigger load locally with defer, before the module that uses them', () => {
  const g = html.indexOf('src="/portfolio/vendor/gsap.min.js"'), s = html.indexOf('src="/portfolio/vendor/ScrollTrigger.min.js"'), m = html.indexOf('<script type="module"');
  assert.ok(g > 0 && s > g && m > s, 'order gsap, ScrollTrigger, module');
  assert.match(html.slice(g - 20, g + 80), /defer/);
  assert.match(html.slice(s - 20, s + 90), /defer/);
});

test('the loader imports the hero and motion modules and loads no remote script', () => {
  assert.match(html, /\/portfolio\/js\/hero3d\.mjs/);
  assert.match(html, /\/portfolio\/js\/motion\.mjs/);
  assert.equal(/<script[^>]+src=["']https?:/i.test(html), false);
});

test('hero has a 3D container behind the text and keeps the photo as the fallback', () => {
  assert.match(html, /<div class="hero-3d" aria-hidden="true"><\/div>/);
  assert.ok(html.indexOf('class="hero-photo"') < html.indexOf('class="hero-3d"'));
  assert.ok(html.indexOf('class="hero-3d"') < html.indexOf('class="wrap hero-inner"'));
});

test('the CSS animations GSAP takes over are switched off only when motion is on', () => {
  assert.match(html, /\.motion-ready \.reveal[^{]*\{[^}]*animation:\s*none/);
  assert.match(html, /\.motion-ready \.photo[^{]*\{[^}]*animation:\s*none/);
});

test('existing features are still wired up', () => {
  for (const needle of ['id="tabs"', 'class="cur-trail"', 'class="hero-route"', 'prefers-reduced-motion', 'IntersectionObserver']) {
    assert.ok(html.includes(needle), needle);
  }
});

test('the six journey steps are unchanged', () => {
  const ol = html.match(/<ol class="steps">([\s\S]*?)<\/ol>/)[1];
  const steps = [...ol.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  assert.deepEqual(steps, [
    '<strong>Create the trip</strong><span>Destination, dates, budget and trip type, then invite your group.</span>',
    '<strong>Explore the city</strong><span>Recommended sights ranked for your trip type, with photos and distances.</span>',
    '<strong>Build each day</strong><span>Assign places to days and add times, notes and estimated costs.</span>',
    '<strong>Get the smart route</strong><span>Pick your stay and each day is ordered nearest-first on a map.</span>',
    '<strong>Split the spending</strong><span>Log expenses, split them fairly and settle up.</span>',
    '<strong>Travel with everything</strong><span>Tickets, documents, flight alerts and offline packs on your phone.</span>',
  ]);
});

test('the page has the section.wrap blocks the content selector is meant to reach', () => {
  assert.ok((html.match(/<section class="wrap[ "]/g) || []).length >= 3);
  assert.equal(/\.motion-ready \.hero-inner/.test(html), false, 'the hero keeps the page CSS entrance');
});
