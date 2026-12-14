import { Injectable, NgZone, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { MotionGsap, hoverLift, isSameScreen, openOverlay, playPage, playReveal, pressIn, pressOut, revealTargets, shouldRunMotion } from './motion.core';

const PRESS_SELECTOR = 'button, a, [role="button"], [role="tab"], .trip-card, .card';
const HOVER_SELECTOR = '.card, .trip-card, .booking-card, .expense-card';
const OVERLAY_SELECTOR = '.modal-backdrop .modal, .modal-backdrop .modal-content';

/**
 * App-wide GSAP motion: reveals new cards, press/hover feedback and modal open, for every screen.
 * GSAP loads lazily; under reduced motion, save-data or a failed load nothing is touched.
 */
@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly seen = new WeakSet<Element>();
  private readonly cleanups: Array<() => void> = [];
  private started = false;
  gsap: MotionGsap | null = null;
  private resolveReady!: (g: MotionGsap | null) => void;
  /** Settles once start() has decided: GSAP when motion runs, null when it never will. */
  readonly ready = new Promise<MotionGsap | null>((res) => { this.resolveReady = res; });

  async start(root: HTMLElement | null = document.querySelector<HTMLElement>('.main-content')): Promise<void> {
    if (this.started || typeof window === 'undefined' || !root) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    const env = {
      reducedMotion: !!window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      saveData: !!nav.connection?.saveData,
      cores: nav.hardwareConcurrency || 4,
    };
    if (!shouldRunMotion(env)) { this.resolveReady(null); return; }
    this.started = true;
    try {
      const mod: any = await import('gsap');
      const gsap = (mod.gsap ?? mod.default) as MotionGsap;
      if (!this.started || !gsap) { this.resolveReady(null); return; }
      this.gsap = gsap;
      this.resolveReady(gsap);
      this.zone.runOutsideAngular(() => this.attach(gsap, root));
    } catch {
      this.gsap = null; // the app simply stays static
      this.resolveReady(null);
    }
  }

  /** Runs `fn` outside Angular's zone so GSAP's animation frames never trigger change detection. */
  outside<T>(fn: () => T): T {
    return this.zone.runOutsideAngular(fn);
  }

  stop(): void {
    this.started = false;
    this.cleanups.splice(0).forEach((fn) => fn());
    this.gsap = null;
  }

  private attach(gsap: MotionGsap, root: HTMLElement): void {
    root.querySelectorAll('*').forEach((el) => this.seen.add(el));

    let pending: Element[] = [];
    let frame = 0;
    const flush = () => {
      frame = 0;
      const batch = pending.filter((el) => el.isConnected);
      pending = [];
      playReveal(gsap, revealTargets(batch, this.seen));
    };
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          const el = n as Element;
          pending.push(el, ...Array.from(el.querySelectorAll('*')));
          const overlay = el.matches(OVERLAY_SELECTOR) ? el : el.querySelector(OVERLAY_SELECTOR);
          if (overlay) openOverlay(gsap, overlay);
        });
      }
      if (!frame && pending.length) frame = requestAnimationFrame(flush);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    this.cleanups.push(() => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); });

    // Page transition: only real screen changes, never query-param-only navigations or the first load.
    let previous: ActivatedRouteSnapshot = leaf(this.router.routerState.snapshot.root);
    const nav = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      const next = leaf(this.router.routerState.snapshot.root);
      const same = isSameScreen(previous, next);
      previous = next;
      if (same) return;
      const page = root.querySelector(':scope > :not(router-outlet)');
      if (!page) return;
      // Router events fire inside Angular's zone; GSAP's frame loop must not (it would tick change detection every frame).
      this.outside(() => { gsap.killTweensOf?.(page); playPage(gsap, page); });
    });
    this.cleanups.push(() => nav.unsubscribe());

    const on = (type: string, fn: (e: Event) => void) => {
      document.addEventListener(type, fn, true);
      this.cleanups.push(() => document.removeEventListener(type, fn, true));
    };
    const pressed = (e: Event) => ((e.target as Element | null)?.closest?.(PRESS_SELECTOR) as HTMLElement | null);
    let held: Element | null = null; // released on any pointerup, even one that ends outside the element
    on('pointerdown', (e) => { const t = pressed(e); if (t && !(t as HTMLButtonElement).disabled) { held = t; pressIn(gsap, t); } });
    for (const type of ['pointerup', 'pointercancel']) on(type, () => { if (held) { pressOut(gsap, held); held = null; } });

    if (window.matchMedia('(hover: hover)').matches) {
      const lift = (on_: boolean) => (e: Event) => {
        const t = (e.target as Element | null)?.closest?.(HOVER_SELECTOR);
        if (t) hoverLift(gsap, t, on_);
      };
      on('pointerover', lift(true));
      on('pointerout', lift(false));
    }
  }
}

function leaf(snapshot: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  let route = snapshot;
  while (route.firstChild) route = route.firstChild;
  return route;
}
