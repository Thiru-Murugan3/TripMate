import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';
import { MotionService } from './motion.service';
import { Tween, countUp } from './motion.core';

/**
 * Counts a figure up from zero the first time it shows a number. It writes into the host's own
 * text node, so Angular's binding keeps working: any later change is Angular's and shows at once.
 */
@Directive({ selector: '[appCountUp]', standalone: true })
export class CountUpDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly motion = inject(MotionService);
  private tween: Tween | null = null;
  private observer: MutationObserver | null = null;
  private writing = false;
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    const gsap = await this.motion.ready;
    const node = this.host.firstChild;
    if (!gsap || this.destroyed || !node || node.nodeType !== Node.TEXT_NODE) return;
    const text = node as Text;
    if (!text.data.trim()) return;
    let target = text.data;
    const proxy = { get textContent() { return text.data; }, set textContent(v: string | null) { text.data = v ?? ''; } };
    this.observer = new MutationObserver(() => {
      if (this.writing) return;
      this.tween?.kill?.(); // Angular changed the value: it wins, no animation
      this.tween = null;
      this.observer?.disconnect();
    });
    this.observer.observe(text, { characterData: true });
    const write = new Proxy(proxy, { set: (o, k, v) => { this.writing = true; (o as any)[k] = v; queueMicrotask(() => (this.writing = false)); return true; } });
    this.tween = this.motion.outside(() => countUp(gsap, write, target));
    this.observer.takeRecords();
    if (!this.tween) this.observer.disconnect();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.tween?.kill?.();
    this.observer?.disconnect();
  }
}
