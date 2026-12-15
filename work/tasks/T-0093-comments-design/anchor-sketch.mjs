import { pathToFileURL } from "node:url";
// T-0093 sketch, not product code: the text layer of an anchor (R-0016 section 4, layer 3).
// The anchor is a quote with up to 32 code points of context on each side, a position hint, and,
// among places that match equally well, which one it was (nth of count), all taken from the
// page's visible text with whitespace collapsed.
// Run: node work/tasks/T-0093-comments-design/anchor-sketch.mjs
// Amendment 1: context is cut on whole code points; step 3's exception (a quote stored without
// context that occurs exactly once) is implemented; ties among identical repeats use nth of count.
export const norm = (s) => s.replace(/\s+/g, " ").trim();
const CONTEXT = 32;
const lastCodePoints = (s, n) => Array.from(s).slice(-n).join("");
const firstCodePoints = (s, n) => Array.from(s).slice(0, n).join("");

function occurrences(t, quote) {
  const hits = [];
  for (let i = t.indexOf(quote); i !== -1; i = t.indexOf(quote, i + 1)) hits.push(i);
  return hits;
}
function scorer(t, a) {
  return (i) =>
    (a.prefix && t.slice(0, i).endsWith(a.prefix) ? 1 : 0) + (a.suffix && t.slice(i + a.quote.length).startsWith(a.suffix) ? 1 : 0);
}

export function makeAnchor(text, start, end) {
  const t = norm(text);
  const a = {
    quote: t.slice(start, end),
    prefix: lastCodePoints(t.slice(0, start), CONTEXT),
    suffix: firstCodePoints(t.slice(end), CONTEXT),
    position: start,
  };
  // Which of the equally good places this is, so identical repeats can be told apart later.
  const score = scorer(t, a);
  const best = score(start);
  const tied = occurrences(t, a.quote).filter((i) => score(i) === best);
  return { ...a, nth: tied.indexOf(start), of: tied.length };
}

// Returns {start, end, how} or {orphan: true, why}. No fuzzy matching: the quote must be there exactly.
// needSide: refuse a match where neither side's context is found (rule B, recommended); without it,
// a quote found alone is accepted (rule A, revision 1's comparison).
export function findAnchor(text, a, needSide = true) {
  const t = norm(text);
  const hits = occurrences(t, a.quote);
  if (hits.length === 0) return { orphan: true, why: "quote gone" };
  const hadContext = Boolean(a.prefix || a.suffix);
  if (!hadContext) {
    // Step 3's exception: a quote stored without context attaches only when it occurs exactly once.
    return hits.length === 1 ? { start: hits[0], end: hits[0] + a.quote.length, how: "quote alone, stored without context, only one" } : { orphan: true, why: "no context, several" };
  }
  const score = scorer(t, a);
  const best = Math.max(...hits.map(score));
  if (needSide && best === 0) return { orphan: true, why: "no side matches" };
  const tied = hits.filter((i) => score(i) === best);
  let pick;
  if (tied.length === 1) pick = tied[0];
  else if (needSide) {
    // Identical repeats: take the stored nth only if there are as many as before; otherwise do not guess.
    if (tied.length !== a.of) return { orphan: true, why: `${tied.length} equal places, was ${a.of}` };
    pick = tied[a.nth];
  } else pick = tied.sort((x, y) => Math.abs(x - a.position) - Math.abs(y - a.position))[0];
  const how = best === 2 ? "quote and both sides" : best === 1 ? "quote and one side" : "quote alone";
  return { start: pick, end: pick + a.quote.length, how: tied.length > 1 && needSide ? `${how}, ${a.nth + 1} of ${a.of} equal` : tied.length > 1 ? `${how}, nearest of ${tied.length}` : how };
}

// The demonstration runs only when this file is run, not when anchor-layers-sketch.mjs imports it.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
// The cases. Each has the text, where the commented words are now (or null when they are gone), for judging.
function run(title, v1, quoteAt, cases) {
  const at = typeof quoteAt === "number" ? quoteAt : norm(v1).indexOf(quoteAt.text, quoteAt.from ?? 0);
  const len = typeof quoteAt === "number" ? 0 : quoteAt.text.length;
  const anchor = makeAnchor(v1, at, at + len);
  console.log(`\n== ${title}\nanchor: ${JSON.stringify(anchor)}`);
  const tally = { A: { right: 0, wrong: 0, loose: 0, falseLoose: 0 }, B: { right: 0, wrong: 0, loose: 0, falseLoose: 0 } };
  for (const [name, text, truth] of cases) {
    const judge = (r, k) => {
      if (r.orphan) {
        tally[k][truth === null ? "loose" : "falseLoose"]++;
        return `not attached (${r.why})${truth === null ? "" : "  <- FALSE ORPHAN"}`;
      }
      const right = truth !== null && r.start === truth;
      tally[k][right ? "right" : "wrong"]++;
      return `${r.how} at ${r.start}${right ? "" : "  <- WRONG PART"}`;
    };
    console.log(`${name}\n  rule A (quote alone is enough) -> ${judge(findAnchor(text, anchor, false), "A")}\n  rule B (one side must match)  -> ${judge(findAnchor(text, anchor, true), "B")}`);
  }
  return tally;
}

const where = (text, needle, from = 0) => norm(text).indexOf(needle, from);

const v1 = `Q3 plan. Revenue rose 4% in July. Costs fell. Risks: hiring is slow. Next steps: hire two engineers. Risks: hiring is slow in the EU too.`;
const t1 = run("1. Words inside a sentence, repeated later", v1, { text: "hiring is slow" }, [
  ["v2: a paragraph added before it", `Summary first. ${v1}`, where(`Summary first. ${v1}`, "hiring is slow")],
  ["v3: the same words added elsewhere, context kept", v1.replace("Costs fell.", "Costs fell; hiring is slow."), where(v1.replace("Costs fell.", "Costs fell; hiring is slow."), "hiring is slow. Next")],
  ["v4: the quoted words rewritten (the change asked for)", v1.replace("Risks: hiring is slow. Next", "Risks: hiring is on track. Next"), null],
  ["v5: context on both sides changed, quote twice", v1.replace("Risks: hiring is slow. Next steps", "Open issue: hiring is slow! Then"), where(v1.replace("Risks: hiring is slow. Next steps", "Open issue: hiring is slow! Then"), "hiring is slow!")],
  ["v6: the whole sentence removed", v1.replace("Risks: hiring is slow. ", ""), null],
]);

const ROW = "Owner: to be decided by the team lead"; // longer than the context, so middle rows have identical context
const rows = (n) => Array.from({ length: n }, () => ROW).join(" ");
const table = `Owners table. ${rows(5)} End of table.`;
const row3 = (t) => { let i = -1; for (let k = 0; k < 3; k++) i = norm(t).indexOf(ROW, i + 1); return i; };
const rowAnchorCases = [
  ["150 characters inserted above the table", `${"x".repeat(150)} ${table}`, row3(`${"x".repeat(150)} ${table}`)],
  ["the commented row 3 deleted", `Owners table. ${rows(4)} End of table.`, null],
  ["a sixth identical row added at the end", `Owners table. ${rows(6)} End of table.`, row3(`Owners table. ${rows(6)} End of table.`)],
];
const t2b = (() => {
  const at = row3(table);
  const anchor = makeAnchor(table, at, at + ROW.length);
  console.log(`\n== 2. Identical table rows (the reviewer's case), comment on row 3\nanchor: ${JSON.stringify(anchor)}`);
  const tally = { A: { right: 0, wrong: 0, loose: 0, falseLoose: 0 }, B: { right: 0, wrong: 0, loose: 0, falseLoose: 0 } };
  for (const [name, text, truth] of rowAnchorCases) {
    const judge = (r, k) => {
      if (r.orphan) { tally[k][truth === null ? "loose" : "falseLoose"]++; return `not attached (${r.why})${truth === null ? "" : "  <- FALSE ORPHAN"}`; }
      const right = truth !== null && r.start === truth; tally[k][right ? "right" : "wrong"]++;
      return `${r.how} at ${r.start}${right ? "" : "  <- WRONG PART"}`;
    };
    console.log(`${name}\n  rule A (quote alone is enough) -> ${judge(findAnchor(text, anchor, false), "A")}\n  rule B (one side must match)  -> ${judge(findAnchor(text, anchor, true), "B")}`);
  }
  return tally;
})();

const whole = "Ship it on Friday";
const t3 = run("3. A quote that is the whole text (stored without context, step 3)", whole, { text: whole }, [
  ["unchanged", whole, 0],
  ["changed", "Ship it on Monday", null],
]);

const emoji = `${"🙂".repeat(20)} Nop: ship it`;
const ea = makeAnchor(emoji, norm(emoji).indexOf("Nop"), norm(emoji).indexOf("Nop") + 3);
console.log(`\n== 4. Emoji before the quote: context cut on whole code points\nprefix well formed: ${ea.prefix.isWellFormed()}; prefix length in code points: ${Array.from(ea.prefix).length}`);

const sum = (k) => [t1, t2b, t3].reduce((s, t) => ({ right: s.right + t[k].right, wrong: s.wrong + t[k].wrong, loose: s.loose + t[k].loose, falseLoose: s.falseLoose + t[k].falseLoose }), { right: 0, wrong: 0, loose: 0, falseLoose: 0 });
console.log(`\n== Tally over these ${rowAnchorCases.length + 7} revisions (made up to probe the rules, not a sample of real pages)`);
for (const k of ["A", "B"]) {
  const s = sum(k);
  console.log(`rule ${k}: right part ${s.right}, wrong part ${s.wrong}, rightly not attached ${s.loose}, false orphan ${s.falseLoose}`);
}
}
