# Sign-in screens motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give login, register, verify-email, forgot-password and reset-password shared GSAP motion, and put a turning Three.js dot-globe of India in the hero panel of login and register.

**Architecture:** Pure logic (environment gating, point budget, sphere positions, GSAP entrance/focus/shake/leave) lives in one Angular-free file, `auth-motion.core.ts`, tested under `node --test` by bundling the `.ts` with esbuild on the fly (no browser). A thin `AuthMotionDirective` applies it to each screen; a thin `AuthGlobeComponent` renders the globe. GSAP and Three load through dynamic `import()`, so they land in lazy chunks and the initial bundle does not grow.

**Tech Stack:** Angular 19 standalone components, GSAP 3.15, Three 0.187 (both already in `web/package.json`), esbuild (already in `node_modules`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-12-auth-motion-design.md`

## Global Constraints

- Scope: the five screens under `web/src/app/features/auth/` only. No change to forms, validation, API calls, copy or routing.
- Initial bundle budget stays under the `angular.json` limits (500 kB warning / 1 MB error); component styles stay under 28 kB warning, so new CSS goes in one new small file, not into the existing 600-line files.
- GSAP and Three are imported only through `import('gsap')` / `import('three')` inside functions, never at module top level of anything in the initial bundle.
- Reduced motion (`prefers-reduced-motion: reduce`), no WebGL, data saver, fewer than 4 cores, a failed chunk load or bad data: the screen is exactly today's screen and nothing is hidden. Elements are hidden only by GSAP itself after it has loaded, never by static CSS.
- Globe on phones: 900 points under 700 px wide, otherwise 2,500; pixel ratio capped at 1.5; render loop paused when the panel is off screen or the tab is hidden.
- Palette: saffron dots `#f4a340`, pale route lines `#ffd9a3` on the dark hero panel (the panel is dark in light and dark mode).
- Place data comes from `backend/src/main/resources/discovery/district-favourites-geo.tsv` (rows whose last column is not `est-A`) through a generator script; the Android package must be able to fetch it, so it goes in `web/public/auth/`, not under `portfolio/` (which the Android package excludes).
- Sign-in must never wait on animation: `leave()` resolves after at most 400 ms, and any animation error is swallowed.
- No Chrome or browser is driven during implementation; `ng test` (ChromeHeadless) is not run by this plan.

## Review Focus

- Reduced motion on: no GSAP import, no globe, nothing hidden (Tasks 2, 3, 4).
- WebGL missing, context lost, `places.json` missing/empty/malformed: globe removes itself, the existing clouds and plane stay, no thrown error (Tasks 2, 4).
- GSAP chunk fails to load (offline, blocked): form and text stay visible and usable (Task 3).
- `leave()` on successful sign-in can never delay navigation past 400 ms or block it if GSAP is missing (Tasks 2, 3).
- Error banners that appear later (wrong password) shake the card once per banner, and never when reduced motion is on (Tasks 2, 3).
- Window resize, phone rotation, route change away from the screen: canvas resizes, loop stops, all listeners/observers/GPU objects released on destroy (Task 4).
- Initial bundle does not grow; Three and GSAP are separate lazy chunks (Task 5).

---

### Task 1: Place data and a TypeScript test loader

**Files:**
- Create: `web/scripts/load-ts.mjs`, `web/scripts/build-auth-points.mjs`, `web/scripts/auth-points.test.mjs`
- Create (generated, committed): `web/public/auth/places.json`
- Modify: `web/package.json` (script `auth:points`)

**Interfaces:**
- Produces: `loadTs(path: string): Promise<Record<string, any>>` in `load-ts.mjs` — bundles the given `.ts` file with esbuild (`bundle: true`, `format: 'esm'`, `platform: 'neutral'`, `external: ['gsap','three']`, `write: false`) and returns the imported module namespace (import through a `data:text/javascript;base64,` URL). Later tasks' node tests use it.
- Produces: `web/public/auth/places.json` shape `{ "geo": [[lat, lon], ...], "cities": { "Delhi": [lat, lon], "Jaipur": ..., "Mumbai": ..., "Goa": ..., "Kochi": ..., "Chennai": ... } }`, coordinates rounded to 2 decimals, `geo` thinned to one point per 0.12° cell and at most 2,500 entries, India bounds lat 6–37.5, lon 68–98.

- [ ] **Step 1: Write the failing test** `auth-points.test.mjs`: `places.json` exists; 2,000–2,600 `geo` entries; every pair finite and inside the India bounds; no two points share a 0.12° cell; the six city keys exist with finite pairs; `loadTs` can load a tiny fixture `.ts` (written to a temp dir inside the test) that uses a type annotation and an `interface`, and returns its export.
- [ ] **Step 2: Run** `node --test web/scripts/auth-points.test.mjs` — expect FAIL (files missing).
- [ ] **Step 3: Implement** `load-ts.mjs` and `build-auth-points.mjs` (same row filter and cell thinning as `build-portfolio-points.mjs`, but keep raw lat/lon); add `"auth:points": "node scripts/build-auth-points.mjs"`; run it.
- [ ] **Step 4: Run the test** — expect PASS.
- [ ] **Step 5: Commit** `feat(auth): place data and a TypeScript test loader for the sign-in globe`.

### Task 2: Pure motion core

**Files:**
- Create: `web/src/app/features/auth/motion/auth-motion.core.ts`, `web/scripts/auth-motion-core.test.mjs`

**Interfaces:**
- Consumes: `loadTs` (Task 1), `places.json` shape (Task 1).
- Produces, all exported from `auth-motion.core.ts` (no Angular, no top-level GSAP/Three import):
  - `shouldAnimate(env: {reducedMotion: boolean}): boolean`
  - `shouldRunGlobe(env: {reducedMotion: boolean; hasWebGL: boolean; saveData: boolean; cores: number}): boolean` — false for reduced motion, no WebGL, data saver or `cores < 4`.
  - `globeBudget(width: number): number` — 900 under 700, else 2500.
  - `detectEnv(win?: Window): {reducedMotion; hasWebGL; saveData; cores; width}` (injectable window).
  - `thin<T>(items: T[], max: number): T[]` — even stride, never mutates, returns a copy.
  - `globePositions(geo: [number, number][], cities: Record<string,[number,number]>): {dots: Float32Array; arcs: Float32Array[]}` — unit-sphere xyz for each (lat, lon), longitude shifted so India (lon 80°E, lat 22°N) faces +z; arcs for Delhi→Jaipur→Mumbai→Goa→Kochi→Chennai as 33-sample curves lifted off the sphere (radius up to 1.18 at the middle); empty input gives empty output without throwing.
  - `playEntrance(gsap: GsapLike, root: ParentNode): Tween[]` — staggers `[data-motion]` elements (y 24→0, opacity 0→1, stagger 0.08) and then the `.auth-card, .register-card, .page-shell > :not(.brand)` form card (y 30→0), using `clearProps` so nothing stays inline.
  - `attachFocusLift(gsap: GsapLike, root: ParentNode): () => void` — on `focusin`/`focusout` of `input, select, textarea` lifts the closest `.field, .form-group, label` wrapper by `y: -2` and back; returns an off function removing the listeners.
  - `watchAlerts(gsap: GsapLike, root: ParentNode, MutationObserverCtor): () => void` — when an element matching `[role="alert"]` is added inside `root`, shakes the closest card (`x: [-8, 8, -5, 5, 0]` over 0.4 s); returns a disconnect function.
  - `leave(gsap: GsapLike | null, root: ParentNode, maxMs?: number): Promise<void>` — fades and lifts the card (0.25 s) and resolves on completion or after `maxMs` (default 400), always resolves, never rejects; resolves immediately when `gsap` is null.

- [ ] **Step 1: Write the failing tests** (fake `gsap` recording calls, fake root with `querySelectorAll`/`addEventListener`/`closest`): `shouldRunGlobe` false for each disabling condition and true for a normal desktop; `globeBudget(390) === 900`, `globeBudget(1280) === 2500`; `thin` keeps an even spread, copies, handles empty; `globePositions` returns `dots.length === geo.length * 3`, every dot has unit length ±1e-6, the dot for (22, 80) has the largest z, five arcs starting at Delhi's position with finite values and a middle radius greater than 1, and empty input returns empty; `playEntrance` animates `[data-motion]` with stagger 0.08 and clears props; `attachFocusLift` lifts on focusin and the returned function removes both listeners; `watchAlerts` shakes once per added alert node and the returned function disconnects; `leave` resolves within `maxMs` even if the tween never completes, resolves at once with `null` gsap, and never rejects when gsap throws.
- [ ] **Step 2: Run** `node --test web/scripts/auth-motion-core.test.mjs` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `auth-motion.core.ts` to satisfy the signatures above; `GsapLike`/`Tween` are minimal local interfaces.
- [ ] **Step 4: Run the test** — expect PASS.
- [ ] **Step 5: Commit** `feat(auth): pure motion core for the sign-in screens`.

### Task 3: Motion directive on all five screens

**Files:**
- Create: `web/src/app/features/auth/motion/auth-motion.directive.ts`
- Modify: `web/src/app/features/auth/login/login.component.{ts,html}`, `register/register.component.{ts,html}`, `forgot-password/forgot-password.component.ts`, `reset-password/reset-password.component.ts`, `verify-email/verify-email.component.ts`
- Create: `web/scripts/auth-wiring.test.mjs`

**Interfaces:**
- Consumes: everything exported by `auth-motion.core.ts` (Task 2).
- Produces: standalone `AuthMotionDirective`, selector `[appAuthMotion]`, with `leave(): Promise<void>`; it is exported as `AuthMotionDirective` and also injectable as a template reference (`#motion="appAuthMotion"`, `exportAs: 'appAuthMotion'`). In `ngAfterViewInit` it returns immediately when `!shouldAnimate(detectEnv())`; otherwise `const gsap = (await import('gsap')).gsap` inside a `try`, then `playEntrance`, `attachFocusLift`, `watchAlerts`; any failure leaves the page untouched. `ngOnDestroy` runs every cleanup.

- [ ] **Step 1: Write the failing test** `auth-wiring.test.mjs` (reads the source files as text): each of the five screens' root element (`<main ...>`) carries `appAuthMotion` and its component imports `AuthMotionDirective`; hero text and feature cards on login and register carry `data-motion`; every error banner on the five screens has `role="alert"`; login's success branch awaits `motion.leave()` before `navigateByUrl`, and calling it is wrapped so a rejection still navigates; `auth-motion.directive.ts` and `auth-motion.core.ts` contain no top-level `import ... from 'gsap'` or `'three'` (only `import('gsap')` / `import('three')`).
- [ ] **Step 2: Run** `node --test web/scripts/auth-wiring.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** the directive; add `appAuthMotion`, `data-motion` (login/register: badge, h1, description, each `.feature-card`) and `role="alert"` where missing; in `LoginComponent` obtain the directive with `@ViewChild(AuthMotionDirective)` (or a `viewChild` signal) and change the success branch to `void (this.motion?.leave() ?? Promise.resolve()).catch(() => {}).then(() => this.router.navigateByUrl(...))` keeping the existing failure messages.
- [ ] **Step 4: Run the test**, then `cd web && npx tsc -p tsconfig.app.json --noEmit` — expect PASS and exit 0.
- [ ] **Step 5: Commit** `feat(auth): GSAP entrance, focus lift, alert shake and sign-in exit on the five screens`.

### Task 4: Globe component on login and register

**Files:**
- Create: `web/src/app/features/auth/motion/auth-globe.component.ts`, `web/src/app/features/auth/motion/auth-globe.scss`
- Modify: `web/src/app/features/auth/login/login.component.{ts,html}`, `register/register.component.{ts,html}`
- Create: `web/scripts/auth-globe.test.mjs`

**Interfaces:**
- Consumes: `shouldRunGlobe`, `detectEnv`, `globeBudget`, `thin`, `globePositions` (Task 2); `/auth/places.json` (Task 1).
- Produces: standalone `AuthGlobeComponent`, selector `app-auth-globe`, no inputs. A host element `position:absolute; inset:0; pointer-events:none; opacity:0` that fades to 1 once running. In `ngAfterViewInit`, when `shouldRunGlobe(detectEnv())`, it starts an `IntersectionObserver`, and on first visibility loads `import('three')` and `fetch('/auth/places.json')` together; builds `THREE.Points` (saffron `#f4a340`, additive blending, size 0.012) and a `THREE.Line` per route arc (`#ffd9a3`, revealed over 6 s with `setDrawRange`), yaw sway ±0.5 rad around India, pointer parallax only for `(hover: hover) and (pointer: fine)`; pauses when hidden/off screen; `ResizeObserver` resizes; `webglcontextlost`, any thrown error, invalid or empty data → remove the host element (the existing clouds and plane remain) and stop; `ngOnDestroy` cancels the frame, disconnects every observer, removes listeners, disposes geometries/materials/renderer.
- The failure/gating decisions are extracted to a pure `validateGlobeData(data: unknown): {geo: [number, number][]; cities: Record<string,[number,number]>} | null` exported from `auth-motion.core.ts` (returns `null` for anything that is not the Task 1 shape or has no points) and tested in Task 2's file.

- [ ] **Step 1: Write the failing tests** `auth-globe.test.mjs` (source-text and core): `validateGlobeData` returns `null` for `undefined`, `null`, `{}`, `{geo: []}`, `{geo: 'x'}`, `{geo: [[1, 'a']]}` and an object for the real `places.json`; the component source contains `webglcontextlost`, `IntersectionObserver`, `ResizeObserver`, `dispose()`, `import('three')`, no top-level `from 'three'`; `login.component.html` and `register.component.html` place `<app-auth-globe>` inside their hero panel before `.hero-content`, and both components list `AuthGlobeComponent` in `imports`.
- [ ] **Step 2: Run** `node --test web/scripts/auth-globe.test.mjs web/scripts/auth-motion-core.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** `validateGlobeData` (add to the core with its test cases in `auth-motion-core.test.mjs`), then the component and stylesheet (write `auth-globe.scss` before referencing it in `styleUrls`), then the two template placements.
- [ ] **Step 4: Run the tests and** `cd web && npx tsc -p tsconfig.app.json --noEmit` — expect PASS and exit 0.
- [ ] **Step 5: Commit** `feat(auth): turning dot-globe of India in the login and register hero`.

### Task 5: Whole-build verification and ship

**Files:**
- Modify: `web/package.json` (script `test:auth-motion`)

- [ ] **Step 1: Add** `"test:auth-motion": "node --test scripts/auth-points.test.mjs scripts/auth-motion-core.test.mjs scripts/auth-wiring.test.mjs scripts/auth-globe.test.mjs"` and run `cd web && npm run test:auth-motion` — expect all PASS.
- [ ] **Step 2: Run** `cd web && node --test "scripts/*.test.mjs"` and `cd ../mobile && node --test scripts/package-web.test.mjs` — expect all PASS (existing About-page and packaging tests included).
- [ ] **Step 3: Run** `cd web && npx ng build --configuration production` — expect exit 0 with no budget error; read the output: the initial total must not have grown by more than 10 kB against `origin/development`'s build (build it once on a clean checkout of `origin/development` for the baseline, or compare to the last CI log), and `gsap` and `three` must appear in lazy chunks.
- [ ] **Step 4: Commit** `chore(auth): npm script for the sign-in motion tests`, push, open a PR into `development`, merge once checks pass (standing rule), then fetch `https://tripmate-web-thiru-murugan3.onrender.com/auth/places.json` and expect HTTP 200.
- [ ] **Step 5: Hand-off note for the owner:** visual check of `/login` and `/register` at desktop and phone width (globe visible, text legible, shake on a wrong password, reduced-motion fallback); Karma/ChromeHeadless specs (`npm run test:auth`) were not run here and will run in CI.
