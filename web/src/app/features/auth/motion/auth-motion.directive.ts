import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';
import { GsapLike, attachFocusLift, detectEnv, leave, playEntrance, shouldAnimate, watchAlerts } from './auth-motion.core';

/**
 * Sign-in screen motion: staggered entrance, field focus lift and an error-card shake.
 * GSAP is loaded lazily; with reduced motion, or if it fails to load, the screen is left exactly as it is.
 */
@Directive({ selector: '[appAuthMotion]', standalone: true, exportAs: 'appAuthMotion' })
export class AuthMotionDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private gsap: GsapLike | null = null;
  private destroyed = false;
  private readonly cleanups: Array<() => void> = [];

  /** True once GSAP has loaded and the motion is running. */
  get active(): boolean { return this.gsap !== null; }

  async ngAfterViewInit(): Promise<void> {
    try {
      if (typeof window === 'undefined' || !shouldAnimate(detectEnv())) return;
      const mod: any = await import('gsap');
      const gsap = (mod.gsap ?? mod.default) as GsapLike;
      if (this.destroyed || !gsap) return;
      const el = this.host.nativeElement;
      this.gsap = gsap;
      playEntrance(gsap, el);
      this.cleanups.push(attachFocusLift(gsap, el), watchAlerts(gsap, el, window.MutationObserver));
    } catch {
      this.gsap = null; // the screen simply stays as it is
    }
  }

  /** Fades the card out (at most 400 ms). Never rejects. */
  leave(): Promise<void> {
    return leave(this.gsap, this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cleanups.splice(0).forEach((fn) => fn());
  }
}
