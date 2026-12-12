// Pure logic for the sign-in screens' motion. No Angular, and GSAP/Three are never imported here:
// callers pass GSAP in, so this file is cheap in the initial bundle and testable under `node --test`.

export interface Env { reducedMotion: boolean; hasWebGL: boolean; saveData: boolean; cores: number; width: number }
export interface Tween { kill?(): void }
export interface GsapLike {
  from(target: unknown, vars: Record<string, unknown>): Tween;
  to(target: unknown, vars: Record<string, unknown>): Tween;
  set?(target: unknown, vars: Record<string, unknown>): unknown;
}
export type LatLon = [number, number];
export interface GlobeData { geo: LatLon[]; cities: Record<string, LatLon> }

/** The form card of each screen (login, register, and the shell-based forgot/reset/verify screens). */
export const CARD_SELECTOR = '.auth-card, .register-card, .verify-card, .page-shell > :not(.brand)';
const CARD_ANCESTOR = CARD_SELECTOR;
/** Error alerts only: a success message in the same role must not shake the card. */
const ERROR_ALERT = '[role="alert"]:not(.alert--success):not(.alert-success)';
const ROUTE = ['Delhi', 'Jaipur', 'Mumbai', 'Goa', 'Kochi', 'Chennai'];
const ARC_STEPS = 32;

export function shouldAnimate(env: Pick<Env, 'reducedMotion'>): boolean {
  return !env.reducedMotion;
}

export function shouldRunGlobe(env: Pick<Env, 'reducedMotion' | 'hasWebGL' | 'saveData' | 'cores'>): boolean {
  return !env.reducedMotion && env.hasWebGL && !env.saveData && env.cores >= 4;
}

export function globeBudget(width: number): number {
  return width < 700 ? 900 : 2500;
}

/** Reads the browser features the gating needs. `win` is injectable for tests. */
export function detectEnv(win: any = window): Env {
  let hasWebGL = false;
  try {
    const c = win.document.createElement('canvas');
    hasWebGL = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { /* no WebGL */ }
  const nav = win.navigator || {};
  return {
    reducedMotion: !!win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    hasWebGL,
    saveData: !!(nav.connection && nav.connection.saveData),
    cores: nav.hardwareConcurrency || 4,
    width: win.innerWidth,
  };
}

/** An even spread of at most `max` items, as a new array. */
export function thin<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items.slice();
  return Array.from({ length: max }, (_, i) => items[Math.floor(i * items.length / max)]);
}

/** Accepts only the places.json shape with at least one finite point; anything else is null (the globe then stays off). */
export function validateGlobeData(data: unknown): GlobeData | null {
  const d = data as { geo?: unknown; cities?: unknown } | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.geo) || d.geo.length === 0) return null;
  const pair = (p: unknown): p is LatLon => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (!d.geo.every(pair)) return null;
  let cities: Record<string, LatLon> = {};
  if (d.cities !== undefined) {
    if (!d.cities || typeof d.cities !== 'object' || Array.isArray(d.cities)) return null;
    for (const [k, v] of Object.entries(d.cities as Record<string, unknown>)) if (pair(v)) cities[k] = v;
  }
  return { geo: d.geo as LatLon[], cities };
}

const LAT0 = 22 * Math.PI / 180, LON0 = 80;
function sphere(lat: number, lon: number): [number, number, number] {
  const phi = lat * Math.PI / 180, dl = (lon - LON0) * Math.PI / 180;
  const x = Math.cos(phi) * Math.sin(dl), y0 = Math.sin(phi), z0 = Math.cos(phi) * Math.cos(dl);
  // tilt so (22N, 80E) sits at the centre facing the viewer (+z)
  return [x, y0 * Math.cos(LAT0) - z0 * Math.sin(LAT0), y0 * Math.sin(LAT0) + z0 * Math.cos(LAT0)];
}

/** Unit-sphere xyz for each place, plus one lifted arc per route leg (Delhi to Jaipur to Mumbai to Goa to Kochi to Chennai). */
export function globePositions(geo: LatLon[], cities: Record<string, LatLon>): { dots: Float32Array; arcs: Float32Array[] } {
  const dots = new Float32Array(geo.length * 3);
  geo.forEach(([lat, lon], i) => dots.set(sphere(lat, lon), i * 3));
  const arcs: Float32Array[] = [];
  for (let k = 0; k < ROUTE.length - 1; k++) {
    const a = cities && cities[ROUTE[k]], b = cities && cities[ROUTE[k + 1]];
    if (!a || !b) continue;
    const va = sphere(a[0], a[1]), vb = sphere(b[0], b[1]);
    const arc = new Float32Array((ARC_STEPS + 1) * 3);
    for (let s = 0; s <= ARC_STEPS; s++) {
      const t = s / ARC_STEPS;
      const v = [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t, va[2] + (vb[2] - va[2]) * t];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      const r = 1 + 0.18 * Math.sin(Math.PI * t);
      arc.set([v[0] / len * r, v[1] / len * r, v[2] / len * r], s * 3);
    }
    arcs.push(arc);
  }
  return { dots, arcs };
}

const asArray = (list: ArrayLike<unknown>): unknown[] => Array.from(list as ArrayLike<unknown>);

/** Hero text and feature cards rise in one after another, then the form card. Clears inline styles when done. */
export function playEntrance(gsap: GsapLike, root: ParentNode): Tween[] {
  const tweens: Tween[] = [];
  const items = asArray(root.querySelectorAll('[data-motion]'));
  if (items.length) {
    tweens.push(gsap.from(items, { y: 24, opacity: 0, duration: 0.7, ease: 'power3.out', stagger: 0.08, clearProps: 'opacity,transform' }));
  }
  const card = root.querySelector(CARD_SELECTOR);
  if (card) {
    tweens.push(gsap.from(card, { y: 30, opacity: 0, duration: 0.7, ease: 'power3.out', delay: 0.15, clearProps: 'opacity,transform' }));
  }
  return tweens;
}

/** A focused field's wrapper lifts 2px. Returns a function that removes the listeners. */
export function attachFocusLift(gsap: GsapLike, root: ParentNode): () => void {
  const handler = (up: boolean) => (e: Event) => {
    const t = e.target as Element | null;
    if (!t || !t.matches || !t.matches('input, select, textarea')) return;
    const wrapper = t.closest('.field, .form-group, label');
    if (wrapper) gsap.to(wrapper, up ? { y: -2, duration: 0.2, ease: 'power2.out', overwrite: 'auto' } : { y: 0, duration: 0.2, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform' });
  };
  const inn = handler(true), out = handler(false);
  root.addEventListener('focusin', inn);
  root.addEventListener('focusout', out);
  return () => { root.removeEventListener('focusin', inn); root.removeEventListener('focusout', out); };
}

/** Shakes the card once for every `[role="alert"]` that appears inside `root` (wrong password, server error...). */
export function watchAlerts(gsap: GsapLike, root: ParentNode, MutationObserverCtor?: typeof MutationObserver): () => void {
  if (!MutationObserverCtor) return () => {};
  const observer = new MutationObserverCtor((records) => {
    for (const r of records) {
      for (const n of Array.from(r.addedNodes) as Element[]) {
        if (!n || n.nodeType !== 1) continue;
        const isAlert = (n.matches && n.matches(ERROR_ALERT)) || (n.querySelector && n.querySelector(ERROR_ALERT));
        if (!isAlert) continue;
        const card = (n.closest && n.closest(CARD_ANCESTOR)) || root.querySelector(CARD_SELECTOR);
        if (card) gsap.to(card, shakeVars());
      }
    }
  });
  observer.observe(root as Node, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** GSAP vars for the error shake. The wobble must be `keyframes`: a plain array in `x` is parsed as a string and sticks at -8. */
export function shakeVars(): Record<string, unknown> {
  return { keyframes: { x: [-8, 8, -5, 5, 0] }, duration: 0.4, ease: 'power1.inOut', overwrite: 'auto', clearProps: 'transform' };
}

/** Brings the card back after a fade-out (for when navigation fails and the form must be usable again). Never throws. */
export function restore(gsap: GsapLike | null, root: ParentNode): void {
  try {
    const card = gsap && gsap.set ? root.querySelector(CARD_SELECTOR) : null;
    if (card && gsap && gsap.set) gsap.set(card, { clearProps: 'opacity,transform' });
  } catch { /* nothing to restore */ }
}

/** Play the entrance only if GSAP arrived quickly: later, the screen is already visible and hiding it would flash. */
export function shouldPlayEntrance(elapsedMs: number, visitorBusy: boolean): boolean {
  return elapsedMs <= 150 && !visitorBusy;
}

/** True when the visitor has typed something or is focused in a field of this screen. */
export function userIsBusy(root: ParentNode, active: Element | null): boolean {
  const fields = Array.from(root.querySelectorAll('input, textarea')) as Array<{ value?: string }>;
  if (fields.some((f) => typeof f.value === 'string' && f.value.length > 0)) return true;
  const r = root as unknown as { contains?(n: Node): boolean };
  return !!(active && active.matches && active.matches('input, textarea') && r.contains && r.contains(active));
}

/** Camera distance that frames India (the visible patch of the sphere) in a panel of this aspect ratio, FOV 35. */
export function globeCameraZ(aspect: number): number {
  return Math.min(3.1, 1 + 0.95 / Math.min(1, Math.max(aspect, 0.35)));
}

/** World-space point size that draws each dot `targetPx` pixels wide at the globe's surface (FOV 35). */
export function dotSize(targetPx: number, cameraZ: number, heightPx: number): number {
  return (targetPx * 2 * Math.tan(17.5 * Math.PI / 180) * Math.max(0.2, cameraZ - 1)) / Math.max(1, heightPx);
}

/** Fades the card out before navigating. Always resolves (never rejects), after at most `maxMs`. */
export function leave(gsap: GsapLike | null, root: ParentNode, maxMs = 400): Promise<void> {
  return new Promise<void>((resolve) => {
    const card = gsap ? root.querySelector(CARD_SELECTOR) : null;
    if (!gsap || !card) { resolve(); return; }
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
    const timer = setTimeout(finish, maxMs);
    try {
      gsap.to(card, { opacity: 0, y: -12, duration: 0.25, ease: 'power2.in', overwrite: true, onComplete: finish });
    } catch { finish(); }
  });
}
