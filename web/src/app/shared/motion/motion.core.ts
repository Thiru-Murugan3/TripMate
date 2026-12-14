// Pure logic for the app-wide motion layer. No Angular and no GSAP import: callers pass GSAP in,
// so this file is testable under `node --test` and costs nothing in the initial bundle.

export interface Tween { kill?(): void }
export interface MotionGsap {
  from(target: unknown, vars: Record<string, unknown>): Tween;
  to(target: unknown, vars: Record<string, unknown>): Tween;
  fromTo(target: unknown, from: Record<string, unknown>, to: Record<string, unknown>): Tween;
  set?(target: unknown, vars: Record<string, unknown>): unknown;
  killTweensOf?(target: unknown): void;
}

/** Motion runs unless the visitor asked for less, is saving data, or the device has fewer than 4 cores. */
export function shouldRunMotion(env: { reducedMotion: boolean; saveData: boolean; cores: number }): boolean {
  return !env.reducedMotion && !env.saveData && env.cores >= 4;
}

export const REVEAL_SELECTOR = 'article, .card, .stat, .trip-card, .booking-card, .expense-card, .state-card, li.item, tr';
export const EXCLUDE_SELECTOR = '.auth-card, .register-card, .verify-card, .page-shell, .modal-backdrop, [data-no-motion]';
const MAX_REVEAL = 24;
const CLEAR = 'transform,opacity,visibility';

/** Elements worth revealing out of a batch of added nodes; each is returned once ever (tracked in `seen`). */
export function revealTargets(added: Element[], seen: WeakSet<Element>): Element[] {
  const out: Element[] = [];
  for (const el of added) {
    if (out.length >= MAX_REVEAL) break;
    if (seen.has(el) || !el.matches(REVEAL_SELECTOR) || el.closest(EXCLUDE_SELECTOR)) continue;
    seen.add(el);
    out.push(el);
  }
  return out;
}

export function playReveal(gsap: MotionGsap, els: Element[]): Tween | null {
  if (!els.length) return null;
  return gsap.fromTo(els, { autoAlpha: 0, y: 14 }, {
    autoAlpha: 1, y: 0, duration: 0.4, ease: 'power2.out',
    stagger: { each: 0.07, amount: 0.56 }, clearProps: CLEAR,
  });
}

export function playPage(gsap: MotionGsap, page: Element): Tween {
  return gsap.fromTo(page, { autoAlpha: 0, y: 18 }, {
    autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', clearProps: CLEAR,
  });
}

export function isSameScreen(a: { routeConfig: unknown; params: unknown }, b: { routeConfig: unknown; params: unknown }): boolean {
  return a.routeConfig === b.routeConfig && JSON.stringify(a.params) === JSON.stringify(b.params);
}

export function pressIn(gsap: MotionGsap, el: Element): Tween {
  return gsap.to(el, { scale: 0.97, duration: 0.12, ease: 'power2.out', overwrite: 'auto' });
}
export function pressOut(gsap: MotionGsap, el: Element): Tween {
  return gsap.to(el, { scale: 1, duration: 0.25, ease: 'back.out(2)', overwrite: 'auto', clearProps: 'scale' });
}
export function hoverLift(gsap: MotionGsap, el: Element, on: boolean): Tween {
  return gsap.to(el, { y: on ? -3 : 0, duration: 0.2, ease: 'power2.out', overwrite: 'auto', clearProps: on ? '' : 'y' });
}

export function openOverlay(gsap: MotionGsap, el: Element): Tween {
  return gsap.fromTo(el, { autoAlpha: 0, scale: 0.94 }, {
    autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(1.4)', clearProps: CLEAR,
  });
}
export function closeOverlay(gsap: MotionGsap, el: Element): Promise<void> {
  return new Promise((resolve) => {
    gsap.to(el, { autoAlpha: 0, duration: 0.18, ease: 'power1.in', onComplete: () => resolve() });
  });
}

/** Animates the first number in `finalText` from 0; the element always ends with `finalText` exactly. */
export function countUp(gsap: MotionGsap, el: { textContent: string | null }, finalText: string): Tween | null {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(finalText);
  const target = m ? Number(m[0].replace(/,/g, '')) : NaN;
  if (!m || !Number.isFinite(target)) { el.textContent = finalText; return null; }
  const decimals = m[0].includes('.') ? m[0].split('.')[1].length : 0;
  const grouped = m[0].includes(',');
  const fmt = (n: number) => {
    const s = n.toFixed(decimals);
    if (!grouped) return s;
    const [i, d] = s.split('.');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
  };
  const proxy = { v: 0 };
  return gsap.to(proxy, {
    v: target, duration: 0.9, ease: 'power2.out',
    onUpdate: () => { el.textContent = finalText.replace(m[0], fmt(proxy.v)); },
    onComplete: () => { el.textContent = finalText; },
  });
}
