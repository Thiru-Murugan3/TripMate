# Sign-in screens: GSAP motion and a Three.js dot-globe

## Why
The About page now has a Three.js dot-map hero and GSAP motion. The app's own public screens (login, register, verify-email, forgot password, reset password) are the first thing a signed-out person sees and still feel static. The owner asked for the "whole website" to use Three.js and GSAP, and chose the public and sign-in screens only, with light 3D on phones (answered in conversation, 2026-12-12). Signed-in screens are out of scope.

## Goals
- One shared motion kit used by all five screens, so they stay consistent and cheap to maintain.
- Login and register: a slowly turning dot-globe of India with saffron route arcs in the left hero panel, built from real Suttru place coordinates (the same data as the About page).
- GSAP on all five: staggered entrance of headline, feature cards and form card; fields lift on focus; a short shake when a submit is rejected; a quick exit when sign-in succeeds, before the route changes.
- Everything is progressive: reduced motion, no WebGL, a weak device or a failed library load gives exactly today's screens, with nothing hidden.

## Non-goals / anti-goals
- No changes to forms, validation, API calls, copy or routing; no page transitions for signed-in screens (option C, a later step).
- No new landing page; `/` still redirects to login.
- Must never slow sign-in: if the 3D scene is slow or fails, the person can still log in immediately. A hidden or half-animated form is a failure even if the animation "works".
- No remote scripts or CDNs; libraries come from `node_modules` through the Angular build.

## Constraints
- Angular 19 standalone components; GSAP 3.15 and Three 0.187 already in `web/package.json`.
- Initial bundle budget is 500 kB warning / 1 MB error: GSAP and Three load through dynamic `import()` so they land in lazy chunks and the initial bundle does not grow.
- Component style budget 28 kB warning: new styles go in one small shared stylesheet, not into the existing 600-line files.
- The Android app ships this web build: phones get fewer dots (900 vs 2,500), a pixel ratio capped at 1.5, a paused loop when the tab is hidden or the panel is off screen.
- Navy and saffron palette already used on these screens; the globe uses saffron dots and pale route lines on the dark hero panel (dark in light and dark mode alike).
- Place data: a small static `places.json` served from `web/public/` (derived from `district-favourites-geo.tsv` by the existing generator), fetched only when the globe starts.

## Approaches considered
1. **Shared auth motion kit (chosen).** A directive for GSAP behaviour plus one lazy-loaded globe component, used by all five screens. One place to tune, consistent feel, small cost per screen.
2. Bespoke per page. More variety, five times the code, screens drift apart.
3. The kit plus GSAP transitions between every page. Most polished, but it changes routing for the signed-in app, which is outside the chosen scope; deferred.

## Design
- **`AuthMotionDirective`** (`appAuthMotion`), applied to each screen's root element. Finds `[data-motion]` children and the form card, then lazy-loads GSAP and plays the entrance (hero text and feature cards stagger, card rises). Adds field-focus lift via event listeners, exposes `shake()` for rejected submits and `leave()` (returns a promise, resolved when the exit finishes or after 400 ms at most) for successful sign-in. Does nothing when `prefers-reduced-motion` is set. Elements are hidden only by GSAP itself after it has loaded, never by static CSS.
- **`AuthGlobeComponent`** (`<app-auth-globe>`), placed inside the hero panel of login and register behind the text. Lazy-loads Three, fetches `places.json`, renders points and route arcs, pauses when off screen or hidden, resizes with its container, disposes everything on destroy. On any failure it removes itself and the existing sky (clouds and plane) shows as before. It shares the pure helpers (point budget, positions, environment checks) with the About page by copying the tested logic into the app, not by importing from `public/`.
- **Wiring:** login and register templates get the globe and directive; forgot-password, reset-password and verify-email get the directive only. Submit handlers call `shake()` on rejection and `leave()` before navigating on success.
- **Fallbacks:** reduced motion, no WebGL, data saver, fewer than 4 cores, `places.json` missing or invalid, library chunk failing to load: the screen is today's screen.

## Testing
- Unit tests for the pure helpers (point budget, environment gating, position building, shake/leave timing) with fakes for GSAP.
- Component tests for the globe falling back (no WebGL, bad data) and for the directive doing nothing under reduced motion.
- Existing auth specs keep passing; a production `ng build` stays within the bundle budgets.
- Visual check in a real browser is the owner's, or done only if they ask me to drive Chrome.

## Left to the builder
Exact easing and durations, dot size and camera framing on phones, and the file names, within the constraints above.
