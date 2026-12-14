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
