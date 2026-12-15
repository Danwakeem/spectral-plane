---
task: T-0114
author: architect
---

# T-0114 result: design for commenting on a page in a normal browser, from the app

## What was done
- `docs/research/R-0019-comments-in-the-browser.md`: the design, five founder decisions (E1 to E5), three build tasks (B1 to B3).
- `work/tasks/T-0114-browser-comments-design/prototype/` (`server.mjs`, `run.mjs`, `run-output.txt`): a throwaway Chromium prototype, outside the product tree. To run it, use `node run.mjs` in that folder. It needs the repository's Playwright and nothing else.
- No product code, test or governance file was changed.

## Recommendation
Draw the page in a sandboxed frame on the app's origin, from a new frame address `GET /_frame/pages/<id>?v=<version>`.

- That address carries `sandbox allow-scripts` and the viewer's policy (with `connect-src 'none'`, `frame-ancestors 'self'`, `base-uri https://speck.page/`) in its own header.
- It answers only `Sec-Fetch-Dest: iframe` with `Sec-Fetch-Site: same-origin`, only for your session's own live page, and only at the current version.
- The shell's policy gains `frame-src https://app.speck.page/_frame/` and nothing else.
- Writes go through session-only `/_api/` routes and thin core wrappers (`personOf` plus the existing comment capabilities), so they are `via: session` and shown as "You".
- The chat view's picker, finder and bubble script move into one shared library used by the chat view, the frame address and the React view (AP-003).
- The React view uses a store read with `useSyncExternalStore`, a ref callback for the frame's messages, loaders and actions, and no effects or timers (FDN-027).

## Evidence (tried, Chromium 156 and 158)
- A `srcdoc` frame in the React shell does not run any inline script. The shell's inherited `script-src 'self'` blocks it.
- In the recommended shape, the hostile page:
  - has origin `null`;
  - cannot read the cookie, storage or the parent;
  - cannot reach `/_api/` or anything else (`connect-src 'none'`), and its image beacons are blocked;
  - cannot open windows, move the top page (by script or by a clicked `target=_top` link), or submit forms;
  - cannot move its frame to another site by script, `meta refresh` or a clicked link (refused by the parent's `frame-src`);
  - when it moves to another frame address, the request is `cross-site` and carries no cookie;
  - cannot use its own `<base>`.
- The frame address opened top-level is refused (`Sec-Fetch-Dest: document`). Framed by another site, it is refused, and `frame-ancestors 'self'` blocks it even when served.
- With the shell's policy removed, a `srcdoc` page's requests to `/_api/` left the browser with `Origin: null` and no cookie (`SameSite=Strict` held).

## Not verified
Firefox and Safari; the real HTTPS hosts; that a function's `toString()` survives the Worker's bundling; that the look's stylesheet loads through `<base>`; the clipboard; a busy page freezing the tab. Details are in R-0019 §14.

## Notes
- The contract's option (a) as worded (`srcdoc`) does not work. The recommended option is a variant of it, named (a2) in the study, and compared with (a) to (d).
- No stop condition was hit: no new origin and no charge is needed.
