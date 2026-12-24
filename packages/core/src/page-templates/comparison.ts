// Options against criteria, with a recommendation (T-0240). One table at every width: the options are its columns, and each criterion's name is a full-width
// line above that criterion's values, so the options stay side by side on a phone (T-0243). Past what fits, the table scrolls inside its own box.
import { anchor, esc, page, prose } from "./html";
import { link, list, object, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface Comparison {
  title: string;
  intro?: string;
  options: { name: string; link?: string }[];
  criteria: { name: string; values: string[] }[];
  pick: string;
  why: string;
}

export const COMPARISON: PageTemplate<Comparison> = {
  id: "comparison",
  title: "Comparison",
  useWhen: "Help choose between a few options by comparing them on the same points and saying which one you recommend and why.",
  suggestion: "Compare a gas, a charcoal and an electric grill for a small balcony",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(400),
      options: list(object({ name: text(40), link: link() }, ["name"]), 2, 5),
      criteria: list(
        object({ name: text(60, { description: "What is compared, such as Price" }), values: list(text(120), 2, 5, { description: "One per option, in the order of options" }) }, ["name", "values"]),
        1,
        8,
      ),
      pick: text(40, { description: "The name of the recommended option, copied exactly from options" }),
      why: paragraphs(500, { description: "Why that one" }),
    },
    ["title", "options", "criteria", "pick", "why"],
  ),
  example: {
    title: "Which bike for the commute?",
    intro: "Ten kilometres each way with one steep hill.",
    options: [{ name: "City bike" }, { name: "E-bike", link: "https://example.com/e-bike" }, { name: "Road bike" }],
    criteria: [
      { name: "Price", values: ["$450", "$1,600", "$900"] },
      { name: "The hill", values: ["Hard work", "Easy", "Fine once fit"] },
      { name: "Rain and bags", values: ["Good", "Good", "Poor"] },
    ],
    pick: "E-bike",
    why: "The hill is the reason people give up. It costs more but you will actually ride it.",
  },
  check(d) {
    const names = d.options.map((o) => o.name);
    const errors = d.criteria.flatMap((c, n) => (c.values.length === names.length ? [] : [`criteria[${n}].values: needs exactly ${names.length} values, one for each option, it has ${c.values.length}`]));
    if (new Set(names).size !== names.length) errors.push("options: two options have the same name");
    if (!names.includes(d.pick)) errors.push(`pick: must be copied exactly from an option name: ${names.map((n) => JSON.stringify(n)).join(", ")}`);
    return errors;
  },
  render(d) {
    const picked = d.options.findIndex((o) => o.name === d.pick);
    const mark = (i: number) => (i === picked ? ' class="pick"' : "");
    const head = d.options
      .map((o, i) => `<th scope="col"${mark(i)}>${o.link ? anchor(o.link, o.name) : esc(o.name)}${i === picked ? ' <span class="badge on">Pick</span>' : ""}</th>`)
      .join("");
    // One row group for each criterion: its name heads the row of values under it, without a column of its own.
    // Four or five options can be wider than a phone: the box that then scrolls takes the keyboard's focus and is named for a screen reader (T-0244).
    const scroller = d.options.length > 3 ? ' tabindex="0" role="region" aria-label="Comparison table, scrolls sideways"' : "";
    const rows = d.criteria
      .map(
        (c) =>
          `<tbody><tr><th scope="rowgroup" colspan="${d.options.length}"><span>${esc(c.name)}</span></th></tr>` +
          `<tr>${c.values.map((v, i) => `<td${mark(i)}>${esc(v)}</td>`).join("")}</tr></tbody>`,
      )
      .join("");
    return page({
      art: "comparison",
      title: d.title,
      description: d.intro ?? `${d.pick} is the pick. ${d.why}`,
      lead: d.intro ? prose(d.intro) : "",
      body: [
        `<section id="recommendation" data-look="card"><p><span class="badge on">Recommendation</span></p><h2>${esc(d.pick)}</h2>${prose(d.why)}</section>`,
        `<section id="comparison-table"><div class="compare-box"${scroller}><table class="compare n${d.options.length}"><thead><tr>${head}</tr></thead>${rows}</table></div></section>`,
      ].join("\n"),
      wide: true,
      style:
        ".compare-box{container-type:inline-size;overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius);margin-bottom:1.25rem}" +
        "table.compare{display:table;table-layout:fixed;width:100%;margin:0}table.compare.n4{min-width:28rem}table.compare.n5{min-width:35rem}" +
        "table.compare th,table.compare td{white-space:normal;overflow-wrap:anywhere}table.compare thead th{color:var(--foreground)}" +
        "table.compare thead small{display:block;font-weight:400}table.compare tbody th{background:var(--muted);color:var(--foreground);padding-block:.4rem}" +
        // The name stays in view while the columns scroll, and wraps to the width of the box, not of the table.
        "table.compare tbody th span{display:inline-block;max-width:calc(100cqi - 2rem);position:sticky;left:.6rem}table.compare tbody:last-child tr:last-child td{border-bottom:0}" +
        // The pick: a tint and a line down both sides, so it shows without colour too; its header says the word.
        "table.compare .pick{background:var(--accent);box-shadow:inset 2px 0 var(--tint),inset -2px 0 var(--tint)}table.compare thead .pick{box-shadow:inset 2px 0 var(--tint),inset -2px 0 var(--tint),inset 0 2px var(--tint)}" +
        "@media (max-width:34rem){table.compare th,table.compare td{padding-inline:.6rem}}",
    });
  },
};
