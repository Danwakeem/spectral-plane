// The home page of a connected domain (R-0027 §8, "The home list"): a card for each listed page, drawn as the app draws
// its Pages screen (T-0269): the values are those of workers/api/app (app.css, routes/layout.tsx, routes/pages.tsx,
// components/page-card.tsx) in the default theme, written as plain CSS. What a visitor cannot use is left out.
// One link leads to the app, to sign in there (T-0273, FDN-122): it names the domain and nothing else.
// HTML built here, with no script, served under the same headers as every other answer. Titles and names are what the
// owner or an agent wrote: always text, never markup.
import { GEIST, OPEN_MONO, PIXELIFY } from "./site-fonts";

export interface SitePage {
  /** The page's short name, or null where the domain lists every page and this one has none: then `linkId` is set (T-0289). */
  name: string | null;
  linkId?: string;
  title: string;
  /** When the version shown was made, ISO 8601. */
  date: string;
  /** Whether `/i/<name>/preview.jpg` has a screenshot to answer with. */
  hasPicture: boolean;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escaped = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

const DAY = 86_400_000;

/** The app's words for a date (app/src/lib/when.ts), with a date in UTC: the server knows nothing of the visitor's clock. */
function when(iso: string, now: number): string {
  const then = new Date(iso);
  const age = now - then.getTime();
  if (Number.isNaN(age)) return "";
  if (age < 60_000) return "just now";
  if (age < 3_600_000) return `${Math.floor(age / 60_000)} min ago`;
  if (age < DAY) return `${Math.floor(age / 3_600_000)} hours ago`.replace(/^1 hours/, "1 hour");
  if (age < 2 * DAY) return "yesterday";
  if (age < 7 * DAY) return `${Math.floor(age / DAY)} days ago`;
  const year = then.getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: "numeric" as const } : {};
  return then.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC", ...year });
}

// Under every picture, as in the app: it shows while there is none, or when the picture's answer is not one (its alt is empty).
const PLACEHOLDER =
  '<span class="none" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="m2 2 20 20M10.41 10.41a2 2 0 1 1-2.83-2.83M13.5 13.5 6 21M18 12l3 3M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.05-.22 1.41-.59M21 15V5a2 2 0 0 0-2-2H9"/></svg>Preview not ready yet</span>';

function card(page: SitePage, now: number): string {
  // The picture is under /i/ either way: the home's policy loads pictures from there and /_sdk/ only.
  const name = escaped(page.name ?? page.linkId ?? "");
  const href = page.name === null ? `/a/${name}` : `/${name}`;
  const picture = page.hasPicture ? `<img src="/i/${name}/preview.jpg" alt="" width="1200" height="630" loading="lazy" decoding="async">` : "";
  return (
    `<li><a href="${href}"><span class="shot">${PLACEHOLDER}${picture}</span>` +
    `<span class="about"><h2>${escaped(page.title || page.name || "Untitled")}</h2>` +
    `<time datetime="${escaped(page.date)}" title="${escaped(page.date)}">Published ${when(page.date, now)}</time></span></a></li>\n`
  );
}

// The planet of docs/brand/prism-orbit.svg, as the app's `Planet` draws it (workers/api/app/src/components/planet.tsx).
const PLANET =
  '<svg viewBox="9 27 78 49" shape-rendering="crispEdges" aria-hidden="true"><defs>' +
  '<path id="ring" d="M9 59h3v-4h4v-4h6v-3h5v3h-4v4h-5v4h-3v4h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-5h6v8h-4v5h-7v4h-9v4H57v4H46v4H34v3H21v1h-8v-3H9z"/></defs>' +
  '<use href="#ring" fill="#7854ae" transform="rotate(180 48 51.5)"/><g transform="translate(4 1)">' +
  '<path fill="#592e94" d="M34 26h20v4h8v4h4v8h4v17h-4v8h-4v4h-8v4H34v-4h-8v-4h-4v-8h-4V42h4v-8h4v-4h8z"/>' +
  '<path fill="#9663df" d="M34 27h20v4h8v4h4v15h-7v4h-9v4H36v-4H25v-5h-6v-7h4v-8h4v-4h7z"/>' +
  '<path fill="#d89cfa" d="M34 30h17v4h-6v4H32v4h-8v-5h4v-4h6z"/>' +
  '<path fill="#bd80ee" d="M43 42h19v4H51v4H37v-4h6zM52 66h9v3h-9z"/></g>' +
  '<use href="#ring" fill="#fa8caa"/>' +
  '<path fill="#ffcfac" d="M15 63h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-4h3v7h-4v4h-8v4h-9v4H53v4H42v3H31v2H15z"/>' +
  '<path fill="#9ff1ee" d="M27 66h15v-2h11v-3h10v-4h9v-4h7v2h-7v4h-9v4H53v3H42v2H27z"/></svg>';

const STYLE = `@font-face{font-family:"Geist Variable";font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${GEIST}) format("woff2")}
@font-face{font-family:OpenMono;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,${OPEN_MONO}) format("woff2")}
@font-face{font-family:"Pixelify Sans";font-weight:600;font-display:swap;src:url(data:font/woff2;base64,${PIXELIFY}) format("woff2")}
:root{color-scheme:light dark;--background:#faf7ff;--foreground:#1b1736;--card:#fff;--muted:#efe8fb;--muted-foreground:#5f4f8a;--border:#ddd0f5;--ring:#7854ae;--button:#faf7ff;--button-border:#ddd0f5;--button-hover:#cdf6f4}
@media (prefers-color-scheme:dark){:root{--background:#100f25;--foreground:#f4eefc;--card:#1b1736;--muted:#291d45;--muted-foreground:#b4a3d9;--border:#3a3160;--ring:#bd80ee;--button:rgb(122 106 168/.3);--button-border:#7a6aa8;--button-hover:rgb(122 106 168/.5)}}
*{box-sizing:border-box}
html{background:var(--background)}
body{margin:0;background:var(--background);color:var(--foreground);font:1rem/1.5 "Geist Variable",ui-sans-serif,system-ui,sans-serif}
main{max-width:72rem;margin:0 auto;padding:2rem 1rem}
h1,h2{font-family:OpenMono,ui-monospace,SFMono-Regular,Menlo,monospace}
h1{display:flex;align-items:center;gap:.625rem;margin:0;font:600 1.875rem/2.25rem "Pixelify Sans","Geist Variable",sans-serif;letter-spacing:-.025em}
h1 svg{height:2rem;width:auto;flex:none;image-rendering:pixelated}
header{margin-bottom:1.5rem}
.host{margin:.25rem 0 0;font-size:.875rem;line-height:1.25rem;color:var(--muted-foreground);overflow-wrap:anywhere}
ul{display:grid;grid-template-columns:minmax(0,1fr);gap:1.25rem;list-style:none;margin:0;padding:0}
@media (min-width:40rem){main{padding-inline:1.5rem}ul{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:64rem){ul{grid-template-columns:repeat(3,minmax(0,1fr))}}
li{display:flex;min-width:0}
li a,.empty{border:1px solid var(--border);border-radius:calc(.625rem + 4px);background:var(--card);box-shadow:0 1px 3px 0 rgb(0 0 0/.1),0 1px 2px -1px rgb(0 0 0/.1)}
li a{display:flex;flex-direction:column;flex:1;min-width:0;overflow:hidden;color:inherit;text-decoration:none}
li a:hover{box-shadow:0 4px 6px -1px rgb(0 0 0/.1),0 2px 4px -2px rgb(0 0 0/.1)}
li a:focus-visible{outline:none;box-shadow:0 0 0 2px var(--ring)}
.signin{display:inline-flex;align-items:center;justify-content:center;height:2.5rem;margin-top:.75rem;padding:0 1rem;border:1px solid var(--button-border);border-radius:calc(.625rem - 2px);background:var(--button);box-shadow:0 1px 2px 0 rgb(0 0 0/.05);color:inherit;font-size:.875rem;line-height:1.25rem;font-weight:500;white-space:nowrap;text-decoration:none}
.signin:hover{background:var(--button-hover)}
.signin:focus-visible{outline:none;border-color:var(--ring);box-shadow:0 0 0 3px color-mix(in oklab,var(--ring) 50%,transparent)}
@media (min-width:40rem){header{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:1rem}.signin{grid-column:2;grid-row:1;align-self:center;height:2.25rem;margin:0}}
.shot{display:block;position:relative;width:100%;aspect-ratio:1200/630;overflow:hidden;border-bottom:1px solid var(--border);background:var(--muted)}
.none{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;height:100%;font-size:.75rem;line-height:1rem;color:var(--muted-foreground)}
.none svg{width:1.5rem;height:1.5rem;opacity:.6}
img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top}
.about{display:block;padding:1rem}
h2{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;margin:0;font-size:.875rem;line-height:1.375;font-weight:500;overflow-wrap:anywhere}
time{display:block;margin-top:.375rem;font-size:.75rem;line-height:1rem;color:var(--muted-foreground)}
.empty{margin:0;padding:5.5rem 1.5rem;text-align:center;font-size:.875rem;color:var(--muted-foreground)}`;

/** `appOrigin` is the app's address as the viewer is configured with it; `hostname` is the stored name of the live domain. */
export function siteHomePage(hostname: string, pages: SitePage[], appOrigin: string, now = Date.now()): string {
  const signIn = new URL("/pages", appOrigin);
  signIn.searchParams.set("domain", hostname);
  const cards = pages.map((page) => card(page, now)).join("");
  const list = cards ? `<ul>\n${cards}</ul>` : '<p class="empty">No pages here yet.</p>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escaped(hostname)} · Spectral Plane</title>
<style>
${STYLE}
</style>
</head>
<body>
<main>
<header>
<h1>${PLANET}Spectral Plane</h1>
<p class="host">${escaped(hostname)}</p>
<a class="signin" href="${escaped(signIn.href)}" rel="noopener">Sign in</a>
</header>
${list}
</main>
</body>
</html>
`;
}
