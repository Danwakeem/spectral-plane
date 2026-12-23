// What every page template writes with (T-0240). Every value that reaches a page goes through `esc` (text and attributes), `json` (the one data block a script
// reads) or `anchor` (a checked https: or mailto: link). No value is ever written into a script's code, a style or an event handler.
import { LOOK_LINK } from "../look";
import { artBand, artStyle, type ArtKind } from "./art";
import { safeLink } from "./schema";

export const esc = (value: string | number) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** JSON for a `<script type="application/json">` block: no character that could end the block or open a comment is left as itself. */
const BACKSLASH = String.fromCharCode(92); // scripts/deploy-guard allows no written unicode escapes in Worker sources
export const json = (value: unknown) => JSON.stringify(value).replace(/[<>&\p{Zl}\p{Zp}]/gu, (c) => `${BACKSLASH}u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** Text with blank lines as paragraphs and single line breaks kept. */
export const prose = (value: string) =>
  value
    .split(/\n\s*\n/)
    .map((part) => `<p>${esc(part.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");

/** A link that shows where it goes, so a label can't hide the target. A value that is not a safe link is written as text. */
export function anchor(url: string, label?: string): string {
  const href = safeLink(url);
  if (!href) return esc(label ?? url);
  const target = new URL(href);
  const where = target.protocol === "mailto:" ? target.pathname : target.host;
  return `<a href="${esc(href)}" rel="noopener noreferrer nofollow">${esc(label ?? where)}</a>${label ? ` <small>(${esc(where)})</small>` : ""}`;
}

export const bullets = (items: readonly string[], tag: "ul" | "ol" = "ul") => `<${tag}>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</${tag}>`;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Sunday, 14 March 2027", from a checked YYYY-MM-DD. */
export function longDate(value: string): string {
  const day = new Date(`${value}T00:00:00Z`);
  return `${WEEKDAYS[day.getUTCDay()]}, ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
}
export const shortDate = (value: string) => {
  const day = new Date(`${value}T00:00:00Z`);
  return `${WEEKDAYS[day.getUTCDay()]!.slice(0, 3)} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]!.slice(0, 3)}`;
};
/** "6:30 pm", from a checked HH:MM. */
export function clock(value: string): string {
  const [hour, minute] = value.split(":").map(Number) as [number, number];
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/**
 * Ids for one page's parts, named after what each part is, never repeated. Only a-z, 0-9 and "-". `fixed` are the ids the template writes itself: they are
 * taken whether or not this page has that part, so that a part named like one of them keeps its id when the fixed part is added later.
 */
export function ids(fixed: readonly string[] = []): (name: string, fallback?: string) => string {
  const used = new Set<string>(["intro", "content", ...fixed]);
  return (name, fallback = "part") => {
    const slug = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || fallback;
    let id = /^[a-z]/.test(slug) ? slug : `${fallback}-${slug}`;
    for (let n = 2; used.has(id); n++) id = `${slug}-${n}`;
    used.add(id);
    return id;
  };
}

/** A card with a heading, pinned to by its id. */
export const card = (id: string, heading: string, body: string) => `<section id="${id}" data-look="card"><h2>${esc(heading)}</h2>${body}</section>`;

const STYLE =
  "h1{font-size:2rem;overflow-wrap:anywhere}h2{margin-top:0;font-size:1.375rem}section:not([data-look])>h2{margin-top:2rem}" +
  ".badge{display:inline-block;border:1px solid var(--border);border-radius:999px;padding:0 .6rem;font:600 .75rem/1.7 var(--look-font-mono);white-space:nowrap}" +
  ".badge.on{background:var(--tint);color:var(--background);border-color:var(--tint)}.muted{color:var(--muted-foreground)}" +
  ".rows{list-style:none;padding:0}.rows>li{padding:.6rem 0;border-bottom:1px solid var(--border);margin:0}.rows>li:last-child{border-bottom:0}" +
  "li p,li small{margin:0}li small{display:block}li small.in{display:inline}";

export interface Page {
  /** The template's id: it picks the drawn header and the accent. */
  art: ArtKind;
  title: string;
  /** Plain text for the link preview. */
  description: string;
  /** Html under the heading, already escaped. */
  lead?: string;
  /** Html of the page's parts, already escaped. */
  body: string;
  /** Our own fixed rules; never a value. */
  style?: string;
  /** Our own fixed script; never a value. */
  script?: string;
  wide?: boolean;
}

export function page(p: Page): string {
  const flat = p.description.replace(/\s+/g, " ").trim();
  const description = esc([...flat].length > 200 ? [...flat].slice(0, 197).join("") + "..." : flat);
  return (
    `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n` +
    `<title>${esc(p.title)}</title>\n<meta name="description" content="${description}">\n<meta property="og:title" content="${esc(p.title)}">\n<meta property="og:description" content="${description}">\n` +
    `${LOOK_LINK}\n<style>${STYLE}${artStyle(p.art)}${p.style ?? ""}</style>\n</head>\n<body${p.wide ? ' data-look="wide"' : ""}>\n` +
    `<header id="intro">${artBand(p.art)}<h1>${esc(p.title)}</h1>${p.lead ?? ""}</header>\n<main id="content">\n${p.body}\n</main>\n` +
    `${p.script ? `<script>\n${p.script}\n</script>\n` : ""}</body>\n</html>\n`
  );
}
