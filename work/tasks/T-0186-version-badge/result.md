# T-0186 result

Files: `workers/api/app/src/routes/page-comments.tsx` (version is a `Badge`, `data-version`, still `max-md:sr-only`; variant matches the visibility badge: secondary for a public page's manager, outline otherwise), `workers/api/app/src/app.css` (one Arcade rule: `[data-slot="badge"] { border-radius: var(--radius) }`).

Criteria (real render, Playwright on the browser-test stack, scratch script deleted afterwards; screenshots in `/tmp/spectral-plane/T-0186/`):
1. Normal light (`normal-light.png`): version badge 67×22 vs Private 73×22, both pills.
2. Arcade light/dark (`arcade-light.png`, `arcade-dark.png`): both badges 2px radius, same height, same outline look.
3. Phone 390 (`phone.png`): version badge is sr-only (1×1, text still present), no sideways scroll.
4. No new automated test.
5. `npm run lint:react` and `tsc -p workers/api/app/tsconfig.json` clean. Order: `npm run build:app` after last source change, then page-view-react, app-comments-react, no-sideways-scroll-react: 3 files, 35 tests passed. No port collision.

Not done: nothing. Not rendered: Resolved/thread-number/Sharing badges in Arcade (same CSS rule applies via data-slot).
