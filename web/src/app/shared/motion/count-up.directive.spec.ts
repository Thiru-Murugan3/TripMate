import { Component, NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { gsap } from 'gsap';
import { CountUpDirective } from './count-up.directive';
import { MotionService } from './motion.service';

@Component({ standalone: true, imports: [CountUpDirective], template: '<span appCountUp>{{ v }}</span>' })
class HostComponent { v = '₹12,500'; }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
async function until(read: () => string, want: string): Promise<void> { for (let i = 0; i < 80 && read() !== want; i++) await wait(50); }
function stubMotion(reduced: boolean): void {
  const real = window.matchMedia.bind(window);
  spyOn(window, 'matchMedia').and.callFake((q: string) =>
    q.includes('prefers-reduced-motion') ? ({ matches: reduced } as MediaQueryList) : real(q));
}

describe('CountUpDirective', () => {
  let service: MotionService;
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('main');
    root.className = 'main-content';
    document.body.appendChild(root);
    service = TestBed.inject(MotionService);
  });
  afterEach(() => { service.stop(); root.remove(); });

  it('ends on the exact text', async () => {
    stubMotion(false);
    await service.start(root);
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    await until(() => f.nativeElement.querySelector('span').textContent, '₹12,500');
    expect(f.nativeElement.querySelector('span').textContent).toBe('₹12,500');
  });

  it('starts the count outside Angular', async () => {
    stubMotion(false);
    await service.start(root);
    let inZone = null as boolean | null;
    const real = gsap.to.bind(gsap);
    spyOn(gsap, 'to').and.callFake(((...a: any[]) => { if (inZone === null) inZone = NgZone.isInAngularZone(); return (real as any)(...a); }) as any);
    const f = TestBed.createComponent(HostComponent);
    TestBed.inject(NgZone).run(() => f.detectChanges());
    await until(() => (inZone === null ? 'n' : 'y'), 'y');
    expect(inZone as boolean | null).toBe(false);
  });

  it('leaves the text untouched under reduced motion', async () => {
    stubMotion(true);
    await service.start(root);
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('span').textContent).toBe('₹12,500');
  });

  it('keeps following Angular after the animation, and mid-animation', async () => {
    stubMotion(false);
    await service.start(root);
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    await wait(100);
    f.componentInstance.v = '₹99';
    f.detectChanges();
    await until(() => f.nativeElement.querySelector('span').textContent, '₹99');
    expect(f.nativeElement.querySelector('span').textContent).toBe('₹99');
    f.componentInstance.v = '₹7';
    f.detectChanges();
    expect(f.nativeElement.querySelector('span').textContent).toBe('₹7');
  });
});
