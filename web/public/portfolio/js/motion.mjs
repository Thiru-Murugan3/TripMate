// GSAP + ScrollTrigger motion for the About page. Added on top of the static page:
// with reduced motion, or if a library failed to load, this does nothing and every element stays visible.

export function initMotion({ gsap, ScrollTrigger, root, reduced, fine }) {
  const noop = { killAll() {} };
  if (reduced || !gsap || !ScrollTrigger || !root) return noop;

  const tweens = [], cleanups = [];
  const all = (sel) => Array.from(root.querySelectorAll(sel) || []);
  const track = (t) => { tweens.push(t); return t; };
  const scrollIn = (el, extra = {}) => ({ trigger: el, start: 'top 88%', once: true, ...extra });
  const pointerFine = fine ?? (typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches);

  try {
    gsap.registerPlugin(ScrollTrigger);
    root.documentElement.classList.add('motion-ready');

    // hero text rises in one after another
    const hero = all('.hero-inner > *');
    if (hero.length) track(gsap.from(hero, { y: 28, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08, delay: 0.1, clearProps: 'opacity,transform' }));

    // every content block fades up as it scrolls into view (the journey has its own motion below)
    all('section .wrap > *:not(.steps):not(.photos)').forEach((el) => {
      track(gsap.from(el, { y: 36, opacity: 0, duration: 0.7, ease: 'power2.out', scrollTrigger: scrollIn(el), clearProps: 'opacity,transform' }));
    });

    // journey: steps arrive one by one, photos drift at different speeds, the route line draws with the scroll
    all('.steps li').forEach((li) => {
      track(gsap.from(li, { x: -24, opacity: 0, duration: 0.6, ease: 'power2.out', scrollTrigger: scrollIn(li, { start: 'top 90%' }), clearProps: 'opacity,transform' }));
    });
    all('.photos figure').forEach((fig, i) => {
      track(gsap.to(fig, { yPercent: -6 - i * 3, ease: 'none', scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true } }));
    });
    all('.steps-line path').forEach((path) => {
      const len = path.getTotalLength ? path.getTotalLength() : 0;
      if (!len) return;
      path.style.strokeDasharray = String(len);
      track(gsap.fromTo(path, { strokeDashoffset: len }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: path, start: 'top 80%', end: 'bottom 30%', scrub: true } }));
    });

    // primary buttons lean toward the pointer (mouse only)
    if (pointerFine) {
      all('.btn-primary').forEach((btn) => {
        const move = (e) => {
          const r = btn.getBoundingClientRect();
          const dx = ((e.clientX - (r.left + r.width / 2)) / r.width) * 16, dy = ((e.clientY - (r.top + r.height / 2)) / r.height) * 16;
          track(gsap.to(btn, { x: Math.max(-8, Math.min(8, dx)), y: Math.max(-8, Math.min(8, dy)), duration: 0.25, overwrite: 'auto' }));
        };
        const leave = () => track(gsap.to(btn, { x: 0, y: 0, duration: 0.4, ease: 'power3.out', overwrite: 'auto' }));
        btn.addEventListener('mousemove', move);
        btn.addEventListener('mouseleave', leave);
        cleanups.push(() => { btn.removeEventListener('mousemove', move); btn.removeEventListener('mouseleave', leave); });
      });
    }

    // tab panels cross-fade (the page script swaps the `hidden` attribute first, so wait a tick)
    const tabs = root.querySelector('#tabs');
    if (tabs) {
      const fade = () => setTimeout(() => {
        const panel = root.querySelector('#panels .panel:not([hidden])');
        if (panel) track(gsap.fromTo(panel, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'opacity,transform' }));
      }, 0);
      tabs.addEventListener('click', fade);
      tabs.addEventListener('keydown', fade);
      cleanups.push(() => { tabs.removeEventListener('click', fade); tabs.removeEventListener('keydown', fade); });
    }
  } catch {
    // never leave the page half-hidden because an animation failed to set up
    tweens.forEach((t) => { try { t.scrollTrigger && t.scrollTrigger.kill(); t.kill(); } catch { /* gone */ } });
    try { root.documentElement.classList.remove && root.documentElement.classList.remove('motion-ready'); } catch { /* ignore */ }
    return noop;
  }

  return {
    killAll() {
      cleanups.splice(0).forEach((fn) => fn());
      tweens.splice(0).forEach((t) => { try { t.scrollTrigger && t.scrollTrigger.kill(); t.kill(); } catch { /* already gone */ } });
    },
  };
}
