// The home page of a connected domain (R-0027 §8, "The home list"): HTML built here, with no script, served under the
// same headers as every other answer. Titles are what an agent wrote: always text, never markup.

export interface SitePage {
  name: string;
  title: string;
  /** When the version shown was made, ISO 8601. */
  date: string;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escaped = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

export function siteHomePage(hostname: string, pages: SitePage[]): string {
  const items = pages
    .map((page) => `<li><a href="/${escaped(page.name)}">${escaped(page.title || page.name)}</a> <time datetime="${escaped(page.date)}">${escaped(page.date.slice(0, 10))}</time></li>\n`)
    .join("");
  const list = items ? `<ul>\n${items}</ul>` : "<p>No pages yet.</p>";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escaped(hostname)}</title>
<style>
:root{color-scheme:light dark}
body{max-width:40rem;margin:3rem auto;padding:0 1rem;font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
ul{list-style:none;padding:0}
li{display:flex;justify-content:space-between;gap:1rem;padding:.5rem 0;border-bottom:1px solid #8884}
time{flex:none;opacity:.7}
</style>
</head>
<body>
<h1>${escaped(hostname)}</h1>
${list}
</body>
</html>
`;
}
