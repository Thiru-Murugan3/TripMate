# GSAP motion across the whole app (web + Capacitor APK)

## Intent
Make Suttru feel premium and alive on every screen, not only sign-in. The APK serves the same Angular build, so one implementation covers both.

## Goals
- Route transitions, scroll/first-view reveals, hover/press/modal interactions and number count-ups using GSAP on all feature areas: dashboard, trips, explore, expenses, bookings, notifications, account, admin, invitations, india-catalogue.
- One shared motion layer in `web/src/app/shared/motion` (pure core + directives + route-transition service), reused everywhere.

## Non-goals / anti-goals
- No rewrite of the sign-in motion (`features/auth/motion` stays as is).
- No jank: motion must never block input or delay content; no layout shift.

## Constraints
- GSAP already in `web/package.json`; loaded lazily via dynamic import. Nothing to add in `mobile/`.
- Respect `prefers-reduced-motion`, save-data and low-core devices (near-instant fallback). If GSAP fails to load, screens render normally.
- Animate transform/opacity only; durations <= ~400 ms.
- Remove CSS animations that GSAP replaces so they don't fight.

## Approaches
1. Per-component GSAP code: most control, heavy duplication. Rejected.
2. Shared directives + route service, applied by attribute: small per-screen diff, consistent feel. **Chosen.**
3. CSS-only upgrade: no GSAP, contradicts the request. Rejected.

## Verification
Web build and unit tests pass; `cap sync` so the APK picks up the build.
