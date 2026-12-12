import { AfterViewInit, Component, ElementRef, OnDestroy, inject } from '@angular/core';
import { GlobeData, detectEnv, dotSize, globeBudget, globeCameraZ, globePositions, shouldRunGlobe, thin, validateGlobeData } from './auth-motion.core';

/**
 * A slowly turning dot-globe of India (real Suttru places) with a saffron route, behind the hero text on login and register.
 * Three.js and the place data load lazily, only when the panel is on screen. On any problem this element removes itself
 * and the screen keeps its clouds and plane exactly as before.
 */
@Component({ selector: 'app-auth-globe', standalone: true, template: '', styleUrls: ['./auth-globe.scss'] })
export class AuthGlobeComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private stopped = false;
  private raf = 0;
  private readonly cleanups: Array<() => void> = [];

  ngAfterViewInit(): void {
    try {
      if (typeof window === 'undefined' || !shouldRunGlobe(detectEnv())) { this.give(); return; }
      if (typeof IntersectionObserver === 'undefined') { void this.start(); return; }
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); void this.start(); }
      });
      io.observe(this.host);
      this.cleanups.push(() => io.disconnect());
    } catch { this.give(); }
  }

  ngOnDestroy(): void { this.stop(); }

  /** Stop everything and leave the screen as it was: the clouds and plane stay. */
  private give(): void { this.stop(); this.host.remove(); }

  private stop(): void {
    this.stopped = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.cleanups.splice(0).forEach((fn) => { try { fn(); } catch { /* already gone */ } });
  }

  private async start(): Promise<void> {
    try {
      const [THREE, raw] = await Promise.all([
        import('three'),
        fetch('/auth/places.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('places ' + r.status)))),
      ]);
      const data = validateGlobeData(raw);
      if (this.stopped) return;
      if (!data) { this.give(); return; }
      this.run(THREE, data);
    } catch { this.give(); }
  }

  private run(THREE: typeof import('three'), data: GlobeData): void {
    const host = this.host;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.give(); });
    host.appendChild(canvas);
    this.cleanups.push(() => { renderer.dispose(); canvas.remove(); });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
    const world = new THREE.Group();
    scene.add(world);

    const { dots, arcs } = globePositions(thin(data.geo, globeBudget(window.innerWidth)), data.cities);

    // depth-only sphere: hides the far side of the globe without drawing a ball
    const occluder = new THREE.Mesh(new THREE.SphereGeometry(0.985, 32, 24), new THREE.MeshBasicMaterial({ colorWrite: false }));
    occluder.renderOrder = -1;
    world.add(occluder);

    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(dots, 3));
    const dotMat = new THREE.PointsMaterial({ color: '#f4a340', size: 0.02, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    world.add(new THREE.Points(dotGeo, dotMat));

    const lines = arcs.map((arc) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arc, 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({ color: '#ffd9a3', transparent: true, opacity: 0.95 });
      world.add(new THREE.Line(geo, mat));
      return { geo, mat, count: arc.length / 3 };
    });

    const resize = () => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const z = globeCameraZ(camera.aspect);
      camera.position.set(0, 0, z);
      dotMat.size = dotSize(window.innerWidth < 700 ? 2.4 : 2.2, z, h);
      camera.updateProjectionMatrix();
    };
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resize); ro.observe(host); this.cleanups.push(() => ro.disconnect());
    } else { window.addEventListener('resize', resize); this.cleanups.push(() => window.removeEventListener('resize', resize)); }

    let px = 0, py = 0;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const move = (e: PointerEvent) => { px = (e.clientX / innerWidth - 0.5) * 2; py = (e.clientY / innerHeight - 0.5) * 2; };
      window.addEventListener('pointermove', move, { passive: true });
      this.cleanups.push(() => window.removeEventListener('pointermove', move));
    }

    let visible = true, hidden = document.hidden, t0 = 0;
    const loop = (now: number) => {
      this.raf = 0;
      if (this.stopped) return;
      try {
        if (!t0) t0 = now;
        const t = (now - t0) / 1000;
        world.rotation.y += ((Math.sin(t * 0.2) * 0.5 + px * 0.12) - world.rotation.y) * 0.08;
        world.rotation.x += ((py * 0.08) - world.rotation.x) * 0.08;
        const reveal = Math.min(1, t / 6) * lines.length;
        lines.forEach((l, i) => l.geo.setDrawRange(0, Math.round(l.count * Math.max(0, Math.min(1, reveal - i)))));
        renderer.render(scene, camera);
      } catch { this.give(); return; }
      if (visible && !hidden) this.raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!this.raf && visible && !hidden && !this.stopped) this.raf = requestAnimationFrame(loop); };

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; kick(); });
      io.observe(host); this.cleanups.push(() => io.disconnect());
    }
    const vis = () => { hidden = document.hidden; kick(); };
    document.addEventListener('visibilitychange', vis);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', vis));
    this.cleanups.push(() => {
      occluder.geometry.dispose(); (occluder.material as { dispose(): void }).dispose();
      dotGeo.dispose(); dotMat.dispose(); lines.forEach((l) => { l.geo.dispose(); l.mat.dispose(); });
    });

    host.classList.add('on');
    kick();
  }
}
