// T-0093 sketch, not product code: how a stored comment finds its part again after a revision.
// The anchor is a quote with 32 characters of context on each side and a position hint, all
// taken from the page's visible text with whitespace collapsed (R-0016 section 4).
// Run: node work/tasks/T-0093-comments-design/anchor-sketch.mjs
const norm = (s) => s.replace(/\s+/g, " ").trim();
const CONTEXT = 32;

export function makeAnchor(text, start, end) {
  const t = norm(text);
  return { quote: t.slice(start, end), prefix: t.slice(Math.max(0, start - CONTEXT), start), suffix: t.slice(end, end + CONTEXT), position: start };
}

// Returns {start, end, how} or {orphan: true}. No fuzzy matching: the quote must be there exactly.
// needSide: refuse a match where neither side's context is found (rule B, recommended); without it,
// a quote found alone is accepted (rule A).
export function findAnchor(text, a, needSide = true) {
  const t = norm(text);
  const hits = [];
  for (let i = t.indexOf(a.quote); i !== -1; i = t.indexOf(a.quote, i + 1)) hits.push(i);
  if (hits.length === 0) return { orphan: true };
  const score = (i) =>
    (a.prefix && t.slice(0, i).endsWith(a.prefix) ? 1 : 0) + (a.suffix && t.slice(i + a.quote.length).startsWith(a.suffix) ? 1 : 0);
  const best = Math.max(...hits.map(score));
  if (needSide && best === 0) return { orphan: true };
  const tied = hits.filter((i) => score(i) === best);
  tied.sort((x, y) => Math.abs(x - a.position) - Math.abs(y - a.position));
  const how = best === 2 ? "quote and both sides" : best === 1 ? "quote and one side" : hits.length === 1 ? "quote alone, only one" : "quote alone, nearest to where it was";
  return { start: tied[0], end: tied[0] + a.quote.length, how };
}

const v1 = `Q3 plan. Revenue rose 4% in July. Costs fell. Risks: hiring is slow. Next steps: hire two engineers. Risks: hiring is slow in the EU too.`;
const quote = "hiring is slow";
const at = norm(v1).indexOf(quote);
const anchor = makeAnchor(v1, at, at + quote.length);
const cases = [
  ["v2: a paragraph added before it", `Summary first. ${v1}`],
  ["v3: the same words elsewhere, context kept", v1.replace("Costs fell.", "Costs fell; hiring is slow.")],
  ["v4: the quoted words rewritten (the change the comment asked for)", v1.replace("Risks: hiring is slow. Next", "Risks: hiring is on track. Next")],
  ["v5: context on both sides changed, quote twice", v1.replace("Risks: hiring is slow. Next steps", "Open issue: hiring is slow! Then")],
  ["v6: the whole sentence removed", v1.replace("Risks: hiring is slow. ", "")],
];
console.log("anchor:", JSON.stringify(anchor));
for (const [name, text] of cases) {
  const show = (r) => (r.orphan ? "ORPHAN (shown under 'not on this version')" : `${r.how}: "…${norm(text).slice(Math.max(0, r.start - 12), r.end + 12)}…"`);
  console.log(`${name}\n  rule A (quote alone is enough) -> ${show(findAnchor(text, anchor, false))}\n  rule B (one side must match)  -> ${show(findAnchor(text, anchor, true))}`);
}
