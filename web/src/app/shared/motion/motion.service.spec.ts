import { TestBed } from '@angular/core/testing';
import { gsap } from 'gsap';
import { MotionService } from './motion.service';

function stubMotion(reduced: boolean): void {
  const real = window.matchMedia.bind(window);
  spyOn(window, 'matchMedia').and.callFake((q: string) =>
    q.includes('prefers-reduced-motion') ? ({ matches: reduced, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : real(q));
}
const flush = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

describe('MotionService', () => {
  let root: HTMLElement;
  let service: MotionService;

  beforeEach(() => {
    root = document.createElement('main');
    root.className = 'main-content';
    document.body.appendChild(root);
    service = TestBed.inject(MotionService);
  });
  afterEach(() => { service.stop(); root.remove(); });

  it('does nothing under reduced motion', async () => {
    stubMotion(true);
    await service.start(root);
    const a = document.createElement('article');
    root.appendChild(a);
    await flush();
    expect(service.gsap).toBeNull();
    expect(a.getAttribute('style')).toBeNull();
  });

  it('stays static on a low-core device', async () => {
    stubMotion(false);
    spyOnProperty(navigator, 'hardwareConcurrency').and.returnValue(2);
    await service.start(root);
    expect(service.gsap).toBeNull();
  });

  it('reveals a card added after start', async () => {
    stubMotion(false);
    await service.start(root);
    const a = document.createElement('article');
    root.appendChild(a);
    await flush();
    expect(gsap.getTweensOf(a).length).toBeGreaterThan(0);
  });

  it('does not animate what was already on the page at start', async () => {
    stubMotion(false);
    const pre = document.createElement('article');
    root.appendChild(pre);
    await service.start(root);
    await flush();
    expect(gsap.getTweensOf(pre).length).toBe(0);
  });

  it('stops observing after stop()', async () => {
    stubMotion(false);
    await service.start(root);
    service.stop();
    const a = document.createElement('article');
    root.appendChild(a);
    await flush();
    expect(gsap.getTweensOf(a).length).toBe(0);
  });
});

import { Component, NgZone } from '@angular/core';
import { Router, RouterOutlet, provideRouter } from '@angular/router';

@Component({ standalone: true, selector: 'app-a', template: 'a' }) class AComponent {}
@Component({ standalone: true, selector: 'app-b', template: 'b' }) class BComponent {}
@Component({ standalone: true, selector: 'app-host', imports: [RouterOutlet], template: '<router-outlet />' }) class HostComponent {}

describe('MotionService route transitions', () => {
  let service: MotionService;
  let router: Router;
  let host: HTMLElement;
  const page = () => host.querySelector(':scope > :not(router-outlet)') as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([
      { path: 'a', component: AComponent }, { path: 'b', component: BComponent }, { path: 'a2', component: AComponent },
    ])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    host.classList.add('main-content');
    document.body.appendChild(host);
    router = TestBed.inject(Router);
    service = TestBed.inject(MotionService);
    stubMotion(false);
    await router.navigateByUrl('/a');   // first navigation is never animated
    await service.start(host);
  });
  afterEach(() => { service.stop(); host.remove(); });

  it('starts the page tween outside Angular so GSAP does not drive change detection', async () => {
    const zone = TestBed.inject(NgZone);
    let inZone = null as boolean | null;
    const real = gsap.fromTo.bind(gsap);
    spyOn(gsap, 'fromTo').and.callFake(((...a: any[]) => { inZone = NgZone.isInAngularZone(); return (real as any)(...a); }) as any);
    await zone.run(() => router.navigateByUrl('/b'));
    expect(inZone as boolean | null).toBe(false);
  });

  it('animates moving to a different screen', async () => {
    await router.navigateByUrl('/b');
    expect(gsap.getTweensOf(page()).length).toBeGreaterThan(0);
  });

  it('keeps the page still when only query params change', async () => {
    await router.navigateByUrl('/a?tab=1');
    await router.navigateByUrl('/a?tab=2');
    expect(gsap.getTweensOf(page()).length).toBe(0);
  });

  it('never leaves the page hidden after rapid navigation', async () => {
    await router.navigateByUrl('/b');
    await router.navigateByUrl('/a2');
    await router.navigateByUrl('/b');
    gsap.globalTimeline.progress(1);
    expect(getComputedStyle(page()).opacity).toBe('1');
    expect(gsap.getTweensOf(page()).length).toBeLessThanOrEqual(1);
  });
});
