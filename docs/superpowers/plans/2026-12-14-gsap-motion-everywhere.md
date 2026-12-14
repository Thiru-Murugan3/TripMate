# GSAP Motion Everywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Drive route transitions, content reveals, press/hover feedback, overlay open/close and number count-ups with GSAP on every screen of the web app and the Capacitor APK.

**Architecture:** One app-wide `MotionService` (root-provided, started by `AppComponent`) lazily imports GSAP and watches `.main-content` with a `MutationObserver`, so every current and future screen is covered with no per-screen tagging. Pure decision logic lives in an Angular-free `motion.core.ts` (testable under `node --test`, same pattern as `auth-motion.core.ts`). A small `appCountUp` directive handles numbers. The APK serves the same build, so `mobile/` needs no code change.

**Tech Stack:** Angular (standalone, zone), GSAP ^3.15.1 (already in `web/package.json`), `node --test` + esbuild `loadTs`, Karma specs for Angular classes.

**Spec:** `docs/superpowers/specs/2026-12-14-gsap-motion-everywhere-design.md`

## Global Constraints

- GSAP is loaded only via `await import('gsap')`; never statically imported outside tests.
- Animate `transform`/`opacity` only (`x`, `y`, `scale`, `autoAlpha`); every tween <= 0.4 s (route page-in may be 0.45 s).
- `prefers-reduced-motion: reduce`, `saveData`, or GSAP load failure => no GSAP motion, screens render exactly as static.
- Always `clearProps` after a tween so components keep their own transforms.
- Sign-in motion (`features/auth/motion`) is untouched; auth screens are excluded from the generic reveal (`.auth-card, .register-card, .verify-card, .page-shell`).
- Where GSAP replaces a CSS animation, delete the CSS one in the same task.
- Never block taps: content is never hidden for longer than 0.1 s of stagger delay per item, capped at 8 items (0.56 s max delay).

## Review Focus

- Query-param-only navigation (trip tabs, filters) must NOT replay the page transition.
- Rapid back-to-back navigation must kill the previous tween, never leave a page at opacity 0.
- A reveal target removed from the DOM mid-tween must not throw.
- A list that re-renders (filter, polling refresh) must not re-stagger the whole list each time.
- Count-up with `0`, negative, `NaN`, or formatted-currency input must end showing the exact final text.

---

### Task 1: Pure motion core

**Files:**
- Create: `web/src/app/shared/motion/motion.core.ts`
- Test: `web/scripts/motion-core.test.mjs`
- Modify: `web/package.json` (add script `"test:motion": "node --test scripts/motion-core.test.mjs scripts/motion-wiring.test.mjs"`)

**Interfaces:**
- Produces (all exported from `motion.core.ts`; reuse `GsapLike`/`Tween`/`detectEnv`/`shouldAnimate` by importing from `../../features/auth/motion/auth-motion.core`):
  - `REVEAL_SELECTOR: string` — `'article, .card, .stat, .trip-card, .booking-card, .expense-card, .state-card, li.item, tr'`
  - `EXCLUDE_SELECTOR: string` — `'.auth-card, .register-card, .verify-card, .page-shell, .modal-backdrop, [data-no-motion]'`
  - `revealTargets(added: Element[], seen: WeakSet<Element>): Element[]` — elements matching `REVEAL_SELECTOR`, not inside `EXCLUDE_SELECTOR`, not already in `seen`; marks returned ones as seen; max 24.
  - `playReveal(gsap: GsapLike, els: Element[]): Tween | null` — `gsap.fromTo(els, {autoAlpha:0,y:14}, {autoAlpha:1,y:0,duration:.4,ease:'power2.out',stagger:{each:.07,amount:.56 cap},clearProps:'transform,opacity,visibility'})`; null for empty.
  - `playPage(gsap: GsapLike, page: Element): Tween` — fade+rise 0.45 s, `clearProps`.
  - `isSameScreen(a: {routeConfig: unknown; params: unknown}, b: same): boolean` — same routeConfig and equal `JSON.stringify(params)`.
  - `pressIn(gsap, el)`, `pressOut(gsap, el)` — scale .97 / back to 1 (0.12 s / 0.25 s `back.out`), `overwrite:'auto'`.
  - `hoverLift(gsap, el, on: boolean)` — y -3 / 0, 0.2 s; callers only use it when `matchMedia('(hover: hover)')`.
  - `openOverlay(gsap, el)` — scale .94→1, autoAlpha 0→1, 0.3 s `back.out(1.4)`; `closeOverlay(gsap, el): Promise<void>` — 0.18 s fade, resolves on complete.
  - `countUp(gsap, el: HTMLElement, finalText: string): Tween | null` — parses first number in `finalText` (strip commas); animates a proxy 0→n over 0.9 s, writing `finalText` with the number replaced (keep decimals count, prefix/suffix, thousands commas); `onComplete` and the null/`NaN` path set `el.textContent = finalText` exactly.

- [ ] **Step 1: Write failing tests** in `web/scripts/motion-core.test.mjs` using `loadTs` and a recording fake GSAP (copy `fakeGsap` pattern from `auth-motion-core.test.mjs`, add `fromTo`, `killTweensOf`). Test names and key assertions:
  - `revealTargets skips excluded and already-seen` — `.auth-card` child and a repeated element are not returned; second call with same el returns `[]`.
  - `revealTargets caps at 24`.
  - `playReveal returns null for empty` and `playReveal passes clearProps and stagger`.
  - `isSameScreen true for same config and params, false for different params`.
  - `countUp ends with exact text` for `'₹12,500'`, `'0'`, `'-3.5%'`, `'N/A'` (NaN path sets text immediately, returns null); run the fake tween's `onUpdate`/`onComplete` and assert `el.textContent`.
  - `closeOverlay resolves` — fake `to` invokes `onComplete` synchronously.
- [ ] **Step 2: Run** `cd web && node --test scripts/motion-core.test.mjs` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `motion.core.ts` per Interfaces above.
- [ ] **Step 4: Run** the same command — Expected: all PASS.
- [ ] **Step 5: Commit** `git add web/src/app/shared/motion/motion.core.ts web/scripts/motion-core.test.mjs web/package.json && git commit -m "feat(motion): pure GSAP motion core"`

### Task 2: MotionService (reveals, press, hover, overlays)

**Files:**
- Create: `web/src/app/shared/motion/motion.service.ts`, `web/src/app/shared/motion/motion.service.spec.ts`
- Modify: `web/src/app/app.component.ts` (inject `MotionService`, call `start()` in `ngAfterViewInit`, `stop()` in `ngOnDestroy`)

**Interfaces:**
- Consumes: everything from Task 1.
- Produces: `@Injectable({providedIn:'root'}) class MotionService { start(root?: HTMLElement): Promise<void>; stop(): void; readonly gsap: GsapLike | null; pageIn(page: Element): void }` (`pageIn` used by Task 3).

- [ ] **Step 1: Write failing spec** `motion.service.spec.ts`: (a) with `matchMedia` stubbed to reduced motion, `start()` leaves `service.gsap === null` and appended `<article>` stays visible with no inline style; (b) with motion allowed, appending an `<article>` under a `.main-content` root results in the element having been tweened (assert via `gsap.getTweensOf(el).length > 0` right after a `MutationObserver` flush `await Promise.resolve()`); (c) `stop()` disconnects: later appended nodes get no tween.
- [ ] **Step 2: Run** `cd web && npx ng test --watch=false --browsers=ChromeHeadless --include=src/app/shared/motion/motion.service.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `MotionService`.** `start`: gate with `shouldAnimate(detectEnv())` and `saveData`; dynamic import gsap; run `MutationObserver` on `.main-content` (`childList, subtree`) outside `NgZone` (`runOutsideAngular`), batching added elements per animation frame into `revealTargets` → `playReveal`; also detect added `.modal-backdrop`/`.modal` and call `openOverlay` on its `.modal, .modal-content` child, and wrap close by intercepting nothing (close = element removal, so only open is animated; `closeOverlay` is used only where a component keeps the node during close — skip otherwise). Delegated `pointerdown/up/cancel` listeners on `document` call `pressIn/pressOut` for `button, a, [role=button], [role=tab], .trip-card, .card` (skip `:disabled`); delegated `pointerover/out` with `(hover: hover)` calls `hoverLift` for `.card, .trip-card, .booking-card`. Initial elements present at `start()` are marked `seen` without animating (page transition covers them).
- [ ] **Step 4: Run** the spec — Expected: PASS. Also `cd web && npx ng build` — Expected: success.
- [ ] **Step 5: Commit** `feat(motion): app-wide GSAP reveals, press, hover and overlay motion`

### Task 3: GSAP route transitions (replace View Transitions)

**Files:**
- Modify: `web/src/app/app.config.ts` (remove `withViewTransitions`, `skipSameScreenTransition`, `ViewTransitionInfo` import; keep a plain `provideRouter(routes)`), `web/src/app/app.config.spec.ts` (delete the `skipSameScreenTransition` cases), `web/src/app/shared/motion/motion.service.ts`, `web/src/app/shared/styles/_travel-motion.scss` (delete `tm-vt-out`, `tm-vt-in` keyframes, `::view-transition-*` rules, and the `view-transition-name` rules for `tm-tabbar`/`tm-topbar`)
- Test: `web/src/app/shared/motion/motion.service.spec.ts`

**Interfaces:**
- Consumes: `isSameScreen`, `playPage`. Produces: `MotionService` subscribes to `Router.events` (`ActivationEnd`/`NavigationEnd`) in `start()`; on a real screen change it kills any running page tween (`gsap.killTweensOf(page)`) then `playPage(gsap, document.querySelector('.main-content > :not(router-outlet)'))`; skips on first navigation and on `isSameScreen`.

- [ ] **Step 1: Add failing specs:** navigating `/a`→`/b` tweens the page element; `/a?tab=1`→`/a?tab=2` does not; two navigations in a row leave exactly one active tween and final `opacity` not `0` after `gsap.globalTimeline.progress(1)`.
- [ ] **Step 2: Run** the spec — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces; leaf-route snapshot walk copied from the removed `leaf()` helper into the service.
- [ ] **Step 4: Run** `npx ng test --watch=false --browsers=ChromeHeadless --include=src/app/app.config.spec.ts --include=src/app/shared/motion/motion.service.spec.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(motion): GSAP route transitions replace View Transitions`

### Task 4: Retire the CSS entrance and press animations

**Files:**
- Modify: `web/src/app/shared/styles/_travel-motion.scss`
- Test: `web/scripts/motion-wiring.test.mjs`

- [ ] **Step 1: Write failing wiring test** (`node:test`, reads files): `_travel-motion.scss` contains none of `tm-rise`, `tm-fade`, `tm-vt-`, `:active { scale`, `animation-delay`; still contains `tm-waves`, `tm-sheen`, `tm-float`, `tm-dash`, `tm-shimmer` (ambient loops stay CSS); `app.component.ts` references `MotionService`; `package.json` has `"gsap"`; `mobile/package.json` needs no change.
- [ ] **Step 2: Run** `cd web && node --test scripts/motion-wiring.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Edit the SCSS:** delete the "Entrance choreography" block, the `@for` stagger block, the press `:active` scale rules and the press `transition-property` rule; delete now-unused `tm-rise`, `tm-fade`, `tm-pop`, `tm-vt-*` keyframes (grep first that `tm-pop`/`tm-rise`/`tm-fade` are not referenced by any component stylesheet; if referenced, keep that keyframe). Also remove the `(max-width: 760px)` restriction implicitly: GSAP motion now runs at all widths, so no SCSS change is needed for desktop.
- [ ] **Step 4: Run** the wiring test plus `npm run test:motion` and `npm run test:auth-motion` — Expected: PASS.
- [ ] **Step 5: Commit** `refactor(motion): move entrances and press feedback from CSS to GSAP`

### Task 5: Count-up directive on key figures

**Files:**
- Create: `web/src/app/shared/motion/count-up.directive.ts`, `web/src/app/shared/motion/count-up.directive.spec.ts`
- Modify: `web/src/app/features/dashboard/dashboard.component.ts`, `web/src/app/features/expenses/expense-trips.component.ts`, `web/src/app/features/trips/expense-manager/expense-manager.component.ts`, `web/src/app/features/notifications/notifications.component.ts` (import the directive; add `appCountUp` to the stat/total/count elements in their templates)

**Interfaces:**
- Consumes: `countUp`, `MotionService.gsap`. Produces: `@Directive({selector:'[appCountUp]', standalone:true}) class CountUpDirective` — on `ngAfterViewInit` and whenever the host's text changes (via `MutationObserver` on `characterData/childList`, ignoring its own writes), animates from 0 only the **first** time the text becomes non-empty; later changes set text directly.

- [ ] **Step 1: Failing spec:** host `<span appCountUp>₹12,500</span>` ends with text exactly `₹12,500`; reduced-motion leaves it untouched immediately; changing text later does not re-animate (text equals new value synchronously).
- [ ] **Step 2: Run** `npx ng test --watch=false --browsers=ChromeHeadless --include=src/app/shared/motion/count-up.directive.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the directive and add `appCountUp` to numeric display elements in the four components (find them by their stat/total bindings; only plain-text bindings).
- [ ] **Step 4: Run** the spec, then `npx ng test --watch=false --browsers=ChromeHeadless` (full suite) — Expected: PASS.
- [ ] **Step 5: Commit** `feat(motion): GSAP count-up on dashboard, expense and notification figures`

### Task 6: Build, APK sync and final check

- [ ] **Step 1:** `cd web && npx ng build` — Expected: success, no new budget errors.
- [ ] **Step 2:** `cd web && npm run test:motion && npm run test:auth-motion && npx ng test --watch=false --browsers=ChromeHeadless` — Expected: all PASS.
- [ ] **Step 3:** `cd mobile && npm test && npm run prepare:web && npm run android:sync` — Expected: PASS; `www` contains the new build.
- [ ] **Step 4:** Report to the user which screens carry motion and that browser/device visual checks were not run (Chrome is only opened on request); offer to do them.
- [ ] **Step 5: Commit** any lockfile or `www` changes only if tracked (`git status` first); then push the branch and open a PR into `development`.
