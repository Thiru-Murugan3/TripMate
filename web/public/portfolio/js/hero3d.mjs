// Three.js hero for the About page: India as a cloud of real Suttru places with a saffron route drawn between cities.
// Everything here fails soft: on any problem `onFail` is called once and the static photo hero stays.

const ROUTE = ['Delhi', 'Jaipur', 'Mumbai', 'Goa', 'Kochi', 'Chennai'];
const ARC_STEPS = 32;

export function shouldRun3d({ reducedMotion, hasWebGL, saveData, cores }) {
  return !reducedMotion && hasWebGL && !saveData && cores >= 4;
}

export function pointBudget(width) {
  return width < 700 ? 900 : 2500;
}

/** Reads the browser features shouldRun3d needs. `win` is injectable for tests. */
export function detectEnv(win = window) {
  let hasWebGL = false;
  try {
    const c = win.document.createElement('canvas');
    hasWebGL = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { /* no WebGL */ }
  const nav = win.navigator || {};
  return {
    reducedMotion: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    hasWebGL,
    saveData: !!(nav.connection && nav.connection.saveData),
    cores: nav.hardwareConcurrency || 4,
    width: win.innerWidth,
  };
}

/** An even spread of at most `max` points (phones draw fewer dots). Returns a new array. */
export function thinPoints(points, max) {
  if (points.length <= max) return points.slice();
  return Array.from({ length: max }, (_, i) => points[Math.floor(i * points.length / max)]);
}

/** x,y,z triples for the dots (z is a small fixed jitter so the cloud has depth) and one sampled curve per route leg. */
export function buildPositions(points, cities) {
  const dots = new Float32Array(points.length * 3);
  points.forEach(([x, y], i) => {
    dots[i * 3] = x; dots[i * 3 + 1] = y;
    dots[i * 3 + 2] = (((i * 2654435761) >>> 0) % 1000 / 1000 - 0.5) * 0.08; // deterministic, within +-0.04
  });
  const arcs = [];
  for (let k = 0; k < ROUTE.length - 1; k++) {
    const a = cities && cities[ROUTE[k]], b = cities && cities[ROUTE[k + 1]];
    if (!a || !b) continue;
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = 0.3; // control point lifted toward the viewer
    const arc = new Float32Array((ARC_STEPS + 1) * 3);
    for (let s = 0; s <= ARC_STEPS; s++) {
      const t = s / ARC_STEPS, u = 1 - t;
      arc[s * 3] = u * u * a[0] + 2 * u * t * cx + t * t * b[0];
      arc[s * 3 + 1] = u * u * a[1] + 2 * u * t * cy + t * t * b[1];
      arc[s * 3 + 2] = 2 * u * t * cz;
    }
    arcs.push(arc);
  }
  return { dots, arcs };
}

const isDark = () => {
  const forced = document.documentElement.dataset.theme;
  return forced ? forced === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * Renders the dot map into `container`. Returns { stop() }.
 * `opts.THREE` is the vendored Three.js build; `opts.onFail` is called (once) if the scene cannot run.
 */
export function startHero3d(container, data, opts) {
  const { THREE, onFail } = opts;
  let failed = false, stopped = false, canvas = null, renderer = null, raf = 0;
  const cleanups = [];

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    cleanups.forEach((fn) => { try { fn(); } catch { /* already gone */ } });
    try { renderer && renderer.dispose(); } catch { /* ignore */ }
    if (canvas && canvas.remove) canvas.remove();
  };
  const fail = () => { if (failed) return; failed = true; stop(); try { onFail && onFail(); } catch { /* ignore */ } };

  if (!data || !Array.isArray(data.points) || data.points.length === 0) { fail(); return { stop }; }

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail(); });
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
    camera.position.set(0, 0, 3.4);
    const world = new THREE.Group();
    scene.add(world);

    const { dots, arcs } = buildPositions(data.points, data.cities);
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(dots, 3));
    const dotMat = new THREE.PointsMaterial({ size: 0.014, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false });
    world.add(new THREE.Points(dotGeo, dotMat));

    const lines = arcs.map((arc) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arc, 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      world.add(line);
      return { geo, mat, count: arc.length / 3 };
    });

    const tint = () => {
      const dark = isDark();
      dotMat.color.set(dark ? '#f4a340' : '#e8860c');
      dotMat.blending = dark ? THREE.AdditiveBlending : 0; // additive glow only reads on dark; plain on light
      dotMat.opacity = dark ? 0.85 : 0.75;
      dotMat.needsUpdate = true;
      lines.forEach((l) => l.mat.color.set(dark ? '#ffd9a3' : '#141a33'));
    };
    tint();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', tint);
    const mo = new MutationObserver(tint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    cleanups.push(() => mq.removeEventListener('change', tint), () => mo.disconnect());

    const resize = () => {
      const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the whole map in view in portrait as well as landscape
      camera.position.z = camera.aspect < 1 ? 3.4 / Math.max(camera.aspect, 0.55) : 3.4;
      camera.updateProjectionMatrix();
    };
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resize); ro.observe(container); cleanups.push(() => ro.disconnect());
    } else { addEventListener('resize', resize); cleanups.push(() => removeEventListener('resize', resize)); }

    let px = 0, py = 0;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const move = (e) => { px = (e.clientX / innerWidth - 0.5) * 2; py = (e.clientY / innerHeight - 0.5) * 2; };
      addEventListener('pointermove', move, { passive: true });
      cleanups.push(() => removeEventListener('pointermove', move));
    }

    let visible = true, hidden = document.hidden, t0 = 0, last = 0;
    const loop = (now) => {
      raf = 0;
      if (stopped) return;
      try {
        if (!t0) t0 = now;
        const t = (now - t0) / 1000;
        world.rotation.y += ((Math.sin(t * 0.25) * 0.4 + px * 0.12) - world.rotation.y) * 0.08;
        world.rotation.x += ((py * 0.08 - 0.15) - world.rotation.x) * 0.08;
        const reveal = Math.min(1, t / 6) * lines.length; // legs draw one after another over ~6 s
        lines.forEach((l, i) => l.geo.setDrawRange(0, Math.round(l.count * Math.max(0, Math.min(1, reveal - i)))));
        renderer.render(scene, camera);
      } catch { fail(); return; }
      if (visible && !hidden) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf && visible && !hidden && !stopped) raf = requestAnimationFrame(loop); };

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; kick(); });
      io.observe(container); cleanups.push(() => io.disconnect());
    }
    const vis = () => { hidden = document.hidden; kick(); };
    document.addEventListener('visibilitychange', vis);
    cleanups.push(() => document.removeEventListener('visibilitychange', vis));
    cleanups.push(() => { dotGeo.dispose(); dotMat.dispose(); lines.forEach((l) => { l.geo.dispose(); l.mat.dispose(); }); });
    kick();
  } catch {
    fail();
  }
  return { stop };
}
