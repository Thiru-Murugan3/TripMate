# About page motion upgrade (GSAP + Three.js)

Status: approved by the owner on 2026-12-12 ("run" after the design was proposed).
Page: `web/public/portfolio/index.html`, served at `suttru.in/portfolio/` and `about.suttru.in`.

## Intent
Make the About page feel premium to people arriving from a link, using GSAP and Three.js, without changing the
copy, the app, or the page's navy + saffron look. (Why is the owner's stated aim to improve the page with these
libraries; "premium first impression" is the builder's reading and is unconfirmed.)

## Goals
- Hero: India drawn as a slowly turning cloud of glowing dots built from real Suttru place coordinates, with a few
  saffron route arcs between well-known cities and a gentle pointer parallax. The current hero photo stays as the
  fallback and as the first paint.
- Scroll motion with GSAP + ScrollTrigger: staggered hero text, the "six steps" journey draws its route line as the
  visitor scrolls, section headings and cards reveal and parallax, numbers keep counting up, primary buttons get a
  magnetic hover, tab panels cross-fade.
- Fast on phones: the 3D hero loads only when visible, uses fewer points on small screens, pauses when off screen.

## Non-goals
- No change to copy, structure of the sections, the Angular app, the mobile app, or the backend.
- No framework, bundler or build step for this page; it stays one static HTML file plus assets.

## Anti-goals (a failure even if it "works")
- Motion that fights readability, janks on a mid-range phone, or blocks content when WebGL or JS is unavailable.
- Ignoring `prefers-reduced-motion`, or breaking the existing tabs, count-up, cursor trail or dark mode.

## Constraints
- The installed `gsap` / `three` packages belong to the Angular app, which does not bundle this page. Browser builds
  are copied into `web/public/portfolio/vendor/` (gsap + ScrollTrigger minified, a single-file Three.js build) and
  loaded with `defer`; Three.js is loaded dynamically only when the hero is on screen.
- The portfolio is excluded from the Android package (`mobile/scripts/package-web.mjs`); that must keep working.
- The five photos are about 1 MB each; they get compressed (same look, smaller files).
- Dot cloud data is a small static JSON (about 2-3k sampled places) shipped with the page, not an API call.

## Approaches considered
1. **Dot-map hero from real places (chosen).** Ties the visual to the product ("places for every corner of India"),
   cheap to render, looks distinctive. Trade-off: needs a sampled data file and a WebGL fallback.
2. 3D photo scene (parallax layers of the existing photos in WebGL). Simpler data, but generic and photo-heavy on
   phones.
3. GSAP-only, no 3D. Lightest, but does not use Three.js as asked.
The owner was shown 1 and offered 2 as the alternative; they approved 1.

## Builder's calls (owner can change)
- Reduced motion, no WebGL, or a very small / slow device: show the existing static hero, no 3D.
- India outline comes from the sampled place points themselves (no separate map asset).
- Vendor libraries are committed into the repo (no CDN), so the page works offline and has no third-party runtime.
- Verification is by serving the page locally and checking it renders without console errors at desktop and phone
  widths; browser automation is used only if the owner asks for it.
