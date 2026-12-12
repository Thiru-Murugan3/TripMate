import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const auth = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app', 'features', 'auth');
const read = (p) => readFileSync(join(auth, p), 'utf8');

const screens = {
  login: ['login/login.component.html', 'login/login.component.ts'],
  register: ['register/register.component.html', 'register/register.component.ts'],
  forgot: ['forgot-password/forgot-password.component.ts', 'forgot-password/forgot-password.component.ts'],
  reset: ['reset-password/reset-password.component.ts', 'reset-password/reset-password.component.ts'],
  verify: ['verify-email/verify-email.component.ts', 'verify-email/verify-email.component.ts'],
};

for (const [name, [tpl, ts]] of Object.entries(screens)) {
  test(`${name}: the root element carries appAuthMotion and the component imports the directive`, () => {
    const t = read(tpl), c = read(ts);
    assert.match(t, /<(main|div)[^>]*\bappAuthMotion\b/, 'root element');
    assert.match(c, /imports:\s*\[[^\]]*AuthMotionDirective/);
    assert.match(c, /from ['"]\.\.\/motion\/auth-motion\.directive['"]/);
  });

  test(`${name}: every error banner is a role="alert"`, () => {
    const t = read(tpl);
    const banners = [...t.matchAll(/<div[^>]*class="[^"]*\balert(?:--error|-danger)\b[^"]*"[^>]*>/g)].map((m) => m[0]);
    assert.ok(banners.length >= 1, 'has an error banner');
    for (const b of banners) assert.match(b, /role="alert"/, b);
  });
}

test('login and register mark the hero text and feature cards for the entrance', () => {
  for (const f of ['login/login.component.html', 'register/register.component.html']) {
    const t = read(f);
    for (const needle of ['class="hero-badge" data-motion', '<h1 data-motion', 'class="hero-description" data-motion']) assert.ok(t.includes(needle), `${f}: ${needle}`);
    const cards = t.match(/class="feature-card"/g) || [];
    const marked = t.match(/class="feature-card" data-motion/g) || [];
    assert.ok(cards.length > 0 && cards.length === marked.length, `${f}: feature cards`);
  }
});

test('login waits for the exit animation (max 400 ms) before navigating, and still navigates if it fails', () => {
  const c = read('login/login.component.ts');
  assert.match(c, /ViewChild\(AuthMotionDirective\)|viewChild\(AuthMotionDirective\)/);
  assert.match(c, /\.leave\(\)/);
  assert.match(c, /\.leave\(\)\s*\.catch\(\(\)\s*=>\s*\{\}\)\s*\.then\(go\)/, 'leave, then navigate');
  assert.match(c, /else go\(\)/, 'no GSAP loaded: navigate at once');
  assert.match(c, /\.catch\(\(\)\s*=>\s*\{\}\)/, 'a rejected exit still navigates');
});

test('GSAP and Three are only ever imported lazily in the motion files', () => {
  for (const f of ['motion/auth-motion.directive.ts', 'motion/auth-motion.core.ts']) {
    const t = read(f);
    assert.equal(/^\s*import[^;]*from\s+['"](gsap|three)['"]/m.test(t), false, `${f} has a top-level gsap/three import`);
  }
  assert.match(read('motion/auth-motion.directive.ts'), /import\('gsap'\)/);
});

test('login restores the card if navigation fails after the exit animation', () => {
  const c = read('login/login.component.ts');
  assert.ok((c.match(/motion\?\.restore\(\)/g) || []).length >= 2, 'both the not-ok and the error branch restore');
  assert.match(read('motion/auth-motion.directive.ts'), /restore\(\)/);
});

test('the directive skips the entrance when GSAP arrives late or the visitor is typing', () => {
  const d = read('motion/auth-motion.directive.ts');
  assert.match(d, /shouldPlayEntrance/);
  assert.match(d, /userIsBusy/);
});
