// The skeleton of the pages that wait (T-0125): the app's frame as grey shapes, so that the app taking over is not a flicker. The same markup is
// written into the shell (app-react.ts) before its script has run. Styled by SKELETON_CSS (app-style.ts). No script, no inline style, and nothing
// from a request goes into it: the shape is chosen from the path of the target, from the fixed lists below.
import { PLANET_SVG } from "./planet";

/** The targets that lead to the Pages screen: they get its skeleton (heading, search, tabs, a grid of cards). */
const PAGES_PATHS: readonly string[] = ["/", "/pages"];
/** The target that leads to the server-rendered Allow screen: a narrow card, no app bar (the Allow screen has none). */
const ALLOW_PATHS: readonly string[] = ["/authorize"];

const block = (name: string) => `<i class="sk-b ${name}"></i>`;
const LOADING = `<p class="vh">Loading</p>`;

const BAR =
  `<div class="sk-top"><div class="sk-bar">${block("sk-burger")}` +
  `<span class="sk-brand">${PLANET_SVG}<span class="sk-name">Spectral Plane</span></span>` +
  `<span class="sk-nav">${block("sk-link")}${block("sk-link")}</span>` +
  `<span class="sk-end">${block("sk-icon")}${block("sk-icon sk-round")}</span></div></div>`;

const CARD = `<div class="sk-card">${block("sk-img")}<div class="sk-body">${block("sk-t")}${block("sk-m")}</div></div>`;
const PAGES =
  `${block("sk-title")}${block("sk-sub")}<div class="sk-search">${block("sk-field")}${block("sk-btn")}</div>` +
  `<div class="sk-tabs">${block("sk-tablist")}${block("sk-btn sk-new")}</div>${block("sk-path")}<div class="sk-grid">${CARD.repeat(6)}</div>`;
const PLAIN = `${block("sk-title")}${block("sk-sub")}${block("sk-slab").repeat(3)}`;

/** Which skeleton a target gets: `pages` (the Pages screen), `allow` (the Allow screen) or `plain` (any other screen of the app). */
export function skeletonKind(target: string): "pages" | "allow" | "plain" {
  const path = target.split(/[?#]/, 1)[0] ?? "";
  return PAGES_PATHS.includes(path) ? "pages" : ALLOW_PATHS.includes(path) ? "allow" : "plain";
}

/** The skeleton for a target (a path with a query, or a path). A busy region with a word for a screen reader; the shapes are hidden from it. */
export function skeletonFor(target: string): string {
  const kind = skeletonKind(target);
  if (kind === "allow") {
    return `<div class="sk sk-allow" aria-busy="true">${LOADING}<div class="sk-sheet" aria-hidden="true">${block("sk-h")}${block("sk-line")}${block("sk-line sk-short")}<div class="sk-actions">${block("sk-act")}${block("sk-act")}</div></div></div>`;
  }
  return `<div class="sk sk-shell sk-${kind}" aria-busy="true">${LOADING}<div aria-hidden="true">${BAR}<div class="sk-main">${kind === "pages" ? PAGES : PLAIN}</div></div></div>`;
}
