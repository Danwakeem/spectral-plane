// T-0093 sketch, not product code: an anchor on any element, in layers tried in order (R-0016 §4,
// Amendment 1). Layer 1: the element's id. Layer 2: its path from <body>, accepted only when the
// element there still looks the same (its fingerprint). Layer 3: its text, with context and nth of
// count (the text layer of anchor-sketch.mjs). No layer sure: not attached. The point inside the
// element (a fraction of its box) only places the bubble; it never finds the element.
// The parser below reads only the well-formed samples in this file. The product uses the browser's
// DOMParser, which, unlike this one, adds <tbody> inside tables (in the stored copy and the frame alike).
// Run: node work/tasks/T-0093-comments-design/anchor-layers-sketch.mjs
import { findAnchor, norm } from "./anchor-sketch.mjs";

const VOID = new Set(["img", "br", "hr", "meta", "link", "input", "source", "polyline", "circle", "rect", "path", "line"]);
const SKIP = new Set(["script", "style", "template", "noscript"]);
// What a click may pick: the nearest of these at or above the clicked node (or anything with an id).
const PARTS = new Set(["section", "article", "header", "footer", "figure", "table", "tr", "li", "p", "h1", "h2", "h3", "img", "svg", "ul", "ol", "blockquote", "pre", "figcaption"]);
// The picker: from the clicked node, the nearest part; a picture or chart inside a <figure> gives the figure.
export function pick(node) {
  let e = node;
  while (e.parent && !(PARTS.has(e.tag) || e.attrs?.id)) e = e.parent;
  if ((e.tag === "svg" || e.tag === "img") && e.parent?.tag === "figure") e = e.parent;
  return e;
}
const TRUTH = "data-truth"; // marks, in the samples only, which element a comment is really about; never read by the layers

function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [], parent: null };
  let cur = root;
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { cur.children.push({ text: m[5].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&") }); continue; }
    const [, close, rawTag, rawAttrs, selfClose] = m;
    const tag = rawTag.toLowerCase();
    if (close) { while (cur.tag !== tag && cur.parent) cur = cur.parent; cur = cur.parent ?? root; continue; }
    const attrs = Object.fromEntries([...rawAttrs.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map((a) => [a[1], a[2] ?? ""]));
    const el = { tag, attrs, children: [], parent: cur };
    cur.children.push(el);
    if (!VOID.has(tag) && !selfClose) cur = el;
  }
  return root.children.find((c) => c.tag === "html")?.children.find((c) => c.tag === "body") ?? root;
}
const elements = (n, out = []) => { for (const c of n.children ?? []) if (c.tag) { out.push(c); elements(c, out); } return out; };
const rawText = (n) => (n.text !== undefined ? n.text : SKIP.has(n.tag) ? "" : n.children.map(rawText).join(""));
const textOf = (n) => norm(rawText(n)); // one text function for the pick and the anchor (correction 2)
// The path starts at the nearest ancestor with an id that is unique on the page (else at <body>), so a
// part inside a section with an id keeps its path when the section moves.
const uniqueId = (body, el) => el.attrs?.id && elements(body).filter((x) => x.attrs.id === el.attrs.id).length === 1;
function pathOf(body, el) {
  const steps = [];
  let e = el;
  for (; e.parent && e.tag !== "body"; e = e.parent) {
    if (e !== el && uniqueId(body, e)) break;
    const same = e.parent.children.filter((c) => c.tag === e.tag);
    steps.unshift(`${e.tag}[${same.indexOf(e) + 1}]`);
  }
  return { from: e.tag === "body" || !e.parent ? null : e.attrs.id, steps: steps.join("/") };
}
function atPath(body, path) {
  let e = body;
  if (path.from) {
    const hits = elements(body).filter((x) => x.attrs.id === path.from);
    if (hits.length !== 1) return null;
    e = hits[0];
  }
  for (const step of path.steps.split("/")) {
    const [, tag, n] = step.match(/^(\w+)\[(\d+)\]$/);
    e = e.children.filter((c) => c.tag === tag)[Number(n) - 1];
    if (!e) return null;
  }
  return e;
}
const attrsSig = (n) => (n.tag ? `${n.tag}(${Object.entries(n.attrs).filter(([k]) => k !== TRUTH).map(([k, v]) => `${k}=${v}`).join(",")})[${n.children.map(attrsSig).join("")}]` : "");
// Looks the same: the same tag and the same text; for an element with no text, the same attributes all the way down.
const fingerprint = (el) => `${el.tag}|${textOf(el) || attrsSig(el)}`;
// What the person and the agent see of the part, as plain text, at most 200 code points.
function snapshot(el) {
  const keep = ["id", "alt", "src", "aria-label", "data-look", "viewBox"].filter((k) => el.attrs[k] !== undefined).map((k) => `${k}="${el.attrs[k]}"`);
  const t = textOf(el);
  return Array.from(`<${el.tag}${keep.length ? " " + keep.join(" ") : ""}>${t ? " " + t : ""}`).slice(0, 200).join("");
}

// The body's text with each element's place in it, so the text layer can be asked about one element.
function textIndex(body) {
  let raw = "";
  const spans = new Map();
  (function walk(n) {
    if (n.text !== undefined) { raw += n.text; return; }
    if (SKIP.has(n.tag)) return;
    const start = raw.length;
    n.children.forEach(walk);
    spans.set(n, [start, raw.length]);
  })(body);
  return { raw, spans };
}
// Element-level text anchor: the element's own text as the quote, context from the body's text.
function textAnchor(body, el) {
  const { raw, spans } = textIndex(body);
  const [s, e] = spans.get(el);
  const before = norm(raw.slice(0, s) + "\u0001").slice(0, -1); // collapse as the whole text would, keep a trailing space
  const t = norm(raw);
  const quote = textOf(el);
  if (!quote) return null;
  const start = t.indexOf(quote, Math.max(0, before.length - 1));
  return { start, end: start + quote.length, text: raw };
}

function makeAnchor(body, el, fx, fy) {
  const ids = elements(body).filter((x) => x.attrs.id === el.attrs.id);
  const id = el.attrs.id && ids.length === 1 ? el.attrs.id : null;
  const ta = textAnchor(body, el);
  let text = null;
  if (ta) {
    const all = norm(ta.text);
    const a = { quote: all.slice(ta.start, ta.end), prefix: Array.from(all.slice(0, ta.start)).slice(-32).join(""), suffix: Array.from(all.slice(ta.end)).slice(0, 32).join(""), position: ta.start };
    const score = (i) => (a.prefix && all.slice(0, i).endsWith(a.prefix) ? 1 : 0) + (a.suffix && all.slice(i + a.quote.length).startsWith(a.suffix) ? 1 : 0);
    const hits = []; for (let i = all.indexOf(a.quote); i !== -1; i = all.indexOf(a.quote, i + 1)) hits.push(i);
    const tied = hits.filter((i) => score(i) === score(ta.start));
    text = { ...a, nth: tied.indexOf(ta.start), of: tied.length };
  }
  const twins = elements(body).filter((x) => fingerprint(x) === fingerprint(el)).length;
  return { tag: el.tag, id, path: pathOf(body, el), fingerprint: fingerprint(el), twins, text, at: { fx, fy }, snapshot: snapshot(el) };
}

// Layers in order. Returns {el, layer} or {orphan, why}.
function find(body, a) {
  if (a.id) {
    const hits = elements(body).filter((x) => x.attrs.id === a.id);
    if (hits.length === 1) return { el: hits[0], layer: "1 id" };
  }
  const p = atPath(body, a.path);
  // The path is trusted only if the element there looks the same AND has as many identical twins as before:
  // among identical rows, a row added or removed shifts the path onto a twin.
  const twins = (x) => elements(body).filter((y) => fingerprint(y) === a.fingerprint).length;
  if (p && fingerprint(p) === a.fingerprint && twins(p) === a.twins) return { el: p, layer: "2 path, looks the same" };
  if (a.text) {
    const all = textIndex(body);
    const r = findAnchor(all.raw, a.text, true);
    if (!r.orphan) {
      // The element of the same tag whose own text sits exactly there.
      const t = norm(all.raw);
      const el = elements(body).find((x) => x.tag === a.tag && textOf(x) === a.text.quote && (() => { const s = textAnchor(body, x); return s && s.start === r.start; })());
      if (el) return { el, layer: "3 text with context" };
    }
    return { orphan: true, why: r.orphan ? `text: ${r.why}` : "text found, element not" };
  }
  return { orphan: true, why: "no id, path changed, no text" };
}

// ---- The samples: one page, written twice (with ids on its major parts, and without), and revisions.
const page = (ids, body) => `<html><body>${body.replace(/ ID="([^"]*)"/g, ids ? ' id="$1"' : "")}</body></html>`;
const rows = (n, mark) => Array.from({ length: n }, (_, i) => `<tr${i === mark ? ` ${TRUTH}="row"` : ""}><td>Owner: to be decided by the team lead</td></tr>`).join("\n");
const parts = {
  header: `<header><h1>Q3 plan</h1></header>`,
  summary: `<section ID="summary" ${TRUTH}="summary"><h2>Summary</h2><p>Revenue rose 4% in July.</p></section>`,
  costs: (pts = "0,40 50,20 100,0") => `<section ID="costs"><h2>Costs</h2><figure ID="costs-chart" ${TRUTH}="chart"><svg viewBox="0 0 100 40" data-look="line"><polyline points="${pts}"/></svg><figcaption>Costs by month</figcaption></figure></section>`,
  owners: (n = 5, mark = 2) => `<section ID="owners"><h2>Owners</h2><table>\n${rows(n, mark)}\n</table></section>`,
  risks: (p = "Hiring is slow.") => `<section ID="risks"><h2>Risks</h2><p ${TRUTH}="risk">${p}</p><img ID="team-photo" ${TRUTH}="photo" src="/i/abc" alt="The team"></section>`,
};
const v1 = (o = {}) => [parts.header, o.top ?? "", parts.summary, o.costs ?? parts.costs(), o.owners ?? parts.owners(), o.risks ?? parts.risks()].join("\n");
const revisions = [
  ["a section added at the top", v1({ top: `<section ID="news"><h2>News</h2><p>New hire.</p></section>` })],
  ["the costs and owners sections swapped", [parts.header, parts.summary, parts.owners(), parts.costs(), parts.risks()].join("\n")],
  ["risks moved to the top", [parts.header, parts.risks(), parts.summary, parts.costs(), parts.owners()].join("\n")],
  ["one number in the summary edited (4% to 5%)", v1().replace("rose 4%", "rose 5%")],
  ["the chart redrawn with new numbers", v1({ costs: parts.costs("0,30 50,25 100,5") })],
  ["the commented row deleted", v1({ owners: parts.owners(4, -1) })],
  ["a row added above the commented one", v1({ owners: parts.owners(6, 3) })],
  ["row 1 deleted and a row added at the end (as many twins as before)", v1({ owners: parts.owners(5, 1) })],
  ["the risk sentence rewritten (the change asked for)", v1({ risks: `<section ID="risks"><h2>Risks</h2><p>Hiring is on track.</p><img ID="team-photo" ${TRUTH}="photo" src="/i/abc" alt="The team"></section>` })],
  ["the photo replaced by another picture (debatable: counted as a different part)", v1({ risks: parts.risks().replace('src="/i/abc" alt="The team"', 'src="/i/xyz" alt="Office plan"').replace(` ${TRUTH}="photo"`, "") })],
  ["ids reused carelessly: id summary now on risks", v1().replace(' ID="summary"', "").replace('ID="risks"', 'ID="summary"')],
];
// Each comment: which element (by its truth mark) and where in it the person clicked.
const comments = [["the summary section", "summary", 0.5, 0.1], ["the chart (the picker takes its figure)", "chart", 0.8, 0.3], ["table row 3 of 5 identical", "row", 0.1, 0.5], ["the risk sentence", "risk", 0.3, 0.5], ["the photo", "photo", 0.5, 0.5]];

for (const ids of [true, false]) {
  const body1 = parse(page(ids, v1()));
  console.log(`\n==== The page written ${ids ? "WITH ids on its major parts" : "WITHOUT ids"}`);
  const tally = { right: 0, wrong: 0, loose: 0, falseLoose: 0, byLayer: {} };
  for (const [label, mark, fx, fy] of comments) {
    const truthEl = elements(body1).find((x) => x.attrs[TRUTH] === mark);
    let leaf = truthEl; // the click lands on the innermost first element
    while (leaf.children.some((c) => c.tag)) leaf = leaf.children.find((c) => c.tag);
    // The person clicks, then presses "Larger part" until the outline is on what they mean.
    let el = pick(leaf);
    let larger = 0;
    while (el !== truthEl) {
      if (!el.parent || el.tag === "body") throw new Error(`the picker never reached ${label}`);
      el = pick(el.parent);
      larger++;
    }
    const a = makeAnchor(body1, el, fx, fy);
    console.log(`\n-- comment on ${label}: id ${a.id ?? "none"}, path ${a.path.from ? "#" + a.path.from + "/" : ""}${a.path.steps}, "Larger part" pressed ${larger}x, snapshot ${JSON.stringify(a.snapshot)}, bubble at ${fx},${fy} of its box`);
    for (const [name, html] of revisions) {
      const body = parse(page(ids, html));
      const truth = elements(body).find((x) => x.attrs[TRUTH] === mark) ?? null;
      const r = find(body, a);
      let verdict;
      if (r.orphan) { verdict = truth ? "FALSE ORPHAN" : "not attached (right)"; tally[truth ? "falseLoose" : "loose"]++; }
      else { const ok = r.el === truth; verdict = ok ? `right, by layer ${r.layer}` : `WRONG PART, by layer ${r.layer}`; tally[ok ? "right" : "wrong"]++; tally.byLayer[r.layer] = (tally.byLayer[r.layer] ?? 0) + 1; }
      console.log(`   ${name}: ${verdict}${r.orphan ? ` (${r.why})` : ""}`);
    }
  }
  console.log(`\nTally (${comments.length} comments x ${revisions.length} revisions, made up to probe the layers, not a sample of real pages): right ${tally.right}, wrong part ${tally.wrong}, rightly not attached ${tally.loose}, false orphan ${tally.falseLoose}; found by ${JSON.stringify(tally.byLayer)}`);
}
