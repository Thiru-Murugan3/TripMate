# About page motion upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Three.js dot-map hero and GSAP scroll motion to the static About page without changing its copy or breaking its fallbacks.

**Architecture:** The page stays one static HTML file. Small ES modules under `web/public/portfolio/js/` hold the logic (point projection, a 3D hero, scroll motion); pure functions in them are unit-tested with `node --test`. Browser builds of GSAP and Three.js are copied into `web/public/portfolio/vendor/` and loaded locally. Everything animated is added by JS only after the libraries load, so with no JS, no WebGL or reduced motion the page is the current static page.

**Tech Stack:** GSAP 3.15 + ScrollTrigger, Three.js 0.187 (ES module build), Node 24 (`node --test`), `sharp` (dev only, image compression).

**Spec:** `docs/superpowers/specs/2026-12-12-about-page-motion-design.md`

## Global Constraints

- Page file: `web/public/portfolio/index.html`; no framework, bundler or build step for the page.
- No CDN or third-party runtime: vendor builds are committed under `web/public/portfolio/vendor/`.
- Three.js loads only when the hero is on screen (dynamic `import()`); GSAP scripts use `defer`.
- Reduced motion (`prefers-reduced-motion: reduce`), no WebGL, or a failed library load: the current static page, nothing hidden.
- Existing features keep working: tabs (`#tabs`), count-up numbers, cursor trail canvas (`.cur-trail`), dark mode, `.hero-route` SVG car animation.
- Copy and section structure unchanged. Navy + saffron palette (`--accent: #e8860c`, dark `--accent: #f4a340`).
- The portfolio stays excluded from the Android package (`mobile/scripts/package-web.mjs`, its test must still pass).
- Photos are compressed to at most 350 KB each at 1600 px wide, same look.
- Dot data: about 2,500 points on desktop, 900 on screens under 700 px wide.

## Review Focus

- Reduced motion on: no 3D, no scroll animation, no element hidden (test in Tasks 4 and 5).
- WebGL unavailable or context lost mid-session: hero falls back to the photo, no thrown error (Task 4).
- Libraries fail to load (offline, blocked): all content visible because pre-hide classes are added only by JS after load (Tasks 5 and 6).
- Window resize / phone rotation / tab hidden: canvas resizes, render loop pauses when hidden or off screen (Task 4).
- `places.json` missing, empty or malformed: hero falls back to the photo (Task 4).
- Dark mode switch while open: dot colour follows the theme (Task 4).

---

### Task 1: Vendor the browser builds

**Files:**
- Create: `web/scripts/vendor-portfolio.mjs`, `web/scripts/portfolio-vendor.test.mjs`
- Modify: `web/package.json` (script `portfolio:vendor`)
- Create (generated, committed): `web/public/portfolio/vendor/gsap.min.js`, `ScrollTrigger.min.js`, `three.module.min.js` and every file it imports (e.g. `three.core.min.js`)

**Interfaces:**
- Produces: global `gsap` and `ScrollTrigger` (classic scripts); `import('./vendor/three.module.min.js')` for Three.js.

- [ ] **Step 1: Write the failing test** `portfolio-vendor.test.mjs`: vendor folder contains `gsap.min.js`, `ScrollTrigger.min.js`, `three.module.min.js`; every relative `import ... from './x.js'` inside `three.module.min.js` exists in the folder; none of the files is empty; `index.html` contains no `http` URL in a `<script src>`.
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-vendor.test.mjs` — expect FAIL (folder missing).
- [ ] **Step 3: Implement `vendor-portfolio.mjs`** — copies the three GSAP/Three build files plus their relative imports from `web/node_modules` into the vendor folder; add `"portfolio:vendor": "node scripts/vendor-portfolio.mjs"`; run it.
- [ ] **Step 4: Run the test** — expect PASS.
- [ ] **Step 5: Commit** `chore(portfolio): vendor GSAP and Three.js browser builds`.

### Task 2: Real-place dot data

**Files:**
- Create: `web/public/portfolio/js/india-points.mjs`, `web/scripts/build-portfolio-points.mjs`, `web/scripts/portfolio-points.test.mjs`
- Create (generated, committed): `web/public/portfolio/data/places.json`

**Interfaces:**
- Produces: `projectIndia(lat: number, lon: number): [x: number, y: number]` (equirectangular, `x = (lon - 83) * cos(21.5°)`, `y = lat - 21.5`, scaled so India's bounds lon 68–98, lat 6–37.5 fit `[-1, 1]` on the longer side); `samplePoints(rows: {lat:number,lon:number}[], max: number): [number, number][]` (0.12° grid thinning, keeps the first point per cell, then deterministic even stride down to `max`).
- `places.json` shape: `{ "points": [[x, y], ...], "cities": { "Delhi": [x, y], "Jaipur": [...], "Mumbai": [...], "Goa": [...], "Kochi": [...], "Chennai": [...] } }`, coordinates rounded to 4 decimals.

- [ ] **Step 1: Write the failing tests**: `projectIndia(6, 68)` and `projectIndia(37.5, 98)` stay within `[-1, 1]`; `projectIndia(21.5, 83)` is `[0, 0]`; `samplePoints` of 10,000 rows returns at most `max`, never two points in one 0.12° cell, and gives the same output twice; rows outside India's bounds are dropped; `places.json` has 2,000–2,600 points, every point finite and inside `[-1, 1]`, and all six city keys.
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-points.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** `india-points.mjs`; `build-portfolio-points.mjs` reads `backend/src/main/resources/discovery/district-favourites-geo.tsv`, uses only rows whose last column is not `est-A`, writes `places.json`.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `feat(portfolio): sampled real-place points for the hero`.

### Task 3: Compress the photos

**Files:**
- Modify: `web/package.json` (devDependency `sharp`, script `portfolio:images`)
- Create: `web/scripts/compress-portfolio-images.mjs`, `web/scripts/portfolio-images.test.mjs`
- Modify (in place): `web/public/portfolio/img/{coorg,goa,hero,kodaikanal,munnar}.jpg`

- [ ] **Step 1: Write the failing test**: each of the five images is at most 350 KB, at most 1600 px wide, and still a valid JPEG (width/height read with `sharp`).
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-images.test.mjs` — expect FAIL on sizes.
- [ ] **Step 3: Implement the script** (resize to 1600 px wide, JPEG quality 78, progressive, write back); keep originals out of git by relying on history; run it.
- [ ] **Step 4: Run the test** — expect PASS; open one photo size to confirm it still looks right.
- [ ] **Step 5: Commit** `perf(portfolio): compress hero and journey photos`.

### Task 4: Three.js hero module

**Files:**
- Create: `web/public/portfolio/js/hero3d.mjs`, `web/scripts/portfolio-hero3d.test.mjs`

**Interfaces:**
- Consumes: `places.json` shape from Task 2; vendor Three build from Task 1.
- Produces:
  - `shouldRun3d(env: {reducedMotion: boolean, hasWebGL: boolean, saveData: boolean, cores: number, width: number}): boolean` — false when reduced motion, no WebGL, `saveData`, or `cores < 4`.
  - `pointBudget(width: number): number` — 900 under 700 px, otherwise 2500.
  - `buildPositions(points: [number, number][], cities: Record<string,[number,number]>): {dots: Float32Array, arcs: Float32Array[]}` — dots as x,y,z triples (z a small deterministic jitter within ±0.04), arcs as sampled quadratic curves between the city order Delhi→Jaipur→Mumbai→Goa→Kochi→Chennai (the route is part of the spec).
  - `startHero3d(container: HTMLElement, data: PlacesData, opts: {THREE: typeof import('three'), onFail: () => void}): {stop(): void}` — adds a `<canvas>` inside `container`, renders `THREE.Points` (saffron, additive blending, `devicePixelRatio` capped at 1.5), yaw sway of ±0.4 rad, pointer parallax, route arcs revealed over 6 s; pauses when the tab is hidden or the container is off screen (`IntersectionObserver`); resizes with `ResizeObserver`; recolours on `prefers-color-scheme` change; calls `onFail()` and removes the canvas on `webglcontextlost` or any thrown error.

- [ ] **Step 1: Write the failing tests**: `shouldRun3d` is false for each disabling condition and true for `{reducedMotion:false, hasWebGL:true, saveData:false, cores:8, width:1280}`; `pointBudget(390)` is 900 and `pointBudget(1280)` is 2500; `buildPositions` returns `dots.length === points.length * 3`, arcs for exactly five city pairs, and no NaN; `buildPositions([], {})` returns empty dots and no arcs instead of throwing.
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-hero3d.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** the three pure functions first, then `startHero3d`; the WebGL part is verified manually in Task 6, not in unit tests.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `feat(portfolio): Three.js dot-map hero`.

### Task 5: GSAP scroll motion module

**Files:**
- Create: `web/public/portfolio/js/motion.mjs`, `web/scripts/portfolio-motion.test.mjs`

**Interfaces:**
- Produces: `initMotion(deps: {gsap, ScrollTrigger, root: Document|HTMLElement, reduced: boolean}): {killAll(): void}`. When `reduced` is true it does nothing and adds no class. Otherwise it adds `motion-ready` to `<html>` and creates, using only existing selectors:
  - hero entrance: `.hero-inner > *` staggered fade-up (0.08 s stagger);
  - journey: `.steps li` staggered reveal and the `.photos .photo` figures with a slight vertical parallax (`scrub`), plus a drawn line (`stroke-dashoffset`) on a `.steps-line` SVG path that Task 6 adds;
  - reveal-on-scroll for each section heading (`h2[id$="-title"]`) and `.wrap > *` cards;
  - magnetic hover on `.btn-primary` (translate toward the pointer up to 8 px, back on leave), pointer-fine devices only;
  - tab panel cross-fade when `#tabs` selection changes.

- [ ] **Step 1: Write the failing tests** with fake `gsap`/`ScrollTrigger` objects that record calls and a minimal fake `root`: `reduced: true` → zero `gsap.from/to/fromTo/set` calls and no `motion-ready` class; `reduced: false` → `ScrollTrigger` registered, `motion-ready` added, and the hero entrance targets `.hero-inner > *`; a missing selector (empty root) does not throw; `killAll()` kills every trigger it created.
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-motion.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** `initMotion`; pre-hidden states are set through `gsap.set` after the class is added, never in static CSS.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `feat(portfolio): GSAP scroll motion`.

### Task 6: Wire into the page and verify

**Files:**
- Modify: `web/public/portfolio/index.html` (hero container `.hero-3d` behind `.hero-inner`, `.steps-line` SVG in the journey section, CSS for both, `defer` vendor scripts, one `type="module"` loader script)
- Create: `web/scripts/portfolio-page.test.mjs`

**Interfaces:**
- Consumes: `shouldRun3d`, `pointBudget`, `startHero3d` (Task 4), `initMotion` (Task 5), vendor files (Task 1), `places.json` (Task 2).

- [ ] **Step 1: Write the failing test** `portfolio-page.test.mjs`: `index.html` loads `vendor/gsap.min.js` and `vendor/ScrollTrigger.min.js` with `defer`, imports `./js/hero3d.mjs` and `./js/motion.mjs`, contains no `<script src="http`, still contains `#tabs`, `.cur-trail`, `.hero-route`, `prefers-reduced-motion`, and the six `.steps li` texts are byte-identical to the originals in git (`git show HEAD:...`).
- [ ] **Step 2: Run** `node --test web/scripts/portfolio-page.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement the wiring**: loader checks `shouldRun3d`, dynamically imports the vendor Three build and `places.json` only when `.hero-3d` is visible, on any failure leaves `.hero-photo` visible and hides `.hero-3d`; calls `initMotion` after GSAP loads with `reduced` from `matchMedia`; the hero photo is dimmed (not removed) once the 3D scene is running.
- [ ] **Step 4: Run all** `node --test web/scripts/ mobile/scripts/package-web.test.mjs` — expect PASS (the Android-package exclusion test included).
- [ ] **Step 5: Manual check** with `npm start` in `web/`, open `http://localhost:4200/portfolio/` at 1280 px and 390 px wide: no console errors, dots visible, scroll motion works, tabs and count-up still work; then toggle OS reduced motion and confirm the plain page. (Browser automation only if the owner asks.)
- [ ] **Step 6: Commit** `feat(portfolio): wire the Three.js hero and GSAP motion into the About page`, push, open a PR into `development`, merge after checks pass, then confirm the live page serves `vendor/gsap.min.js` (HTTP 200).
