// Options against criteria, with a recommendation (T-0240). One table, criteria down the side; on a phone each criterion is a block that names each option.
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
    const head = d.options.map((o, i) => `<th scope="col">${o.link ? anchor(o.link, o.name) : esc(o.name)}${i === picked ? ' <span class="badge on">Pick</span>' : ""}</th>`).join("");
    const rows = d.criteria
      .map(
        (c) =>
          `<tr><th scope="row">${esc(c.name)}</th>` +
          c.values.map((v, i) => `<td${i === picked ? ' class="pick"' : ""}><b class="opt">${esc(d.options[i]!.name)}${i === picked ? " (pick)" : ""}: </b>${esc(v)}</td>`).join("") +
          `</tr>`,
      )
      .join("");
    const links = d.options.filter((o) => o.link).map((o) => `<li>${anchor(o.link!, o.name)}</li>`).join("");
    return page({
      art: "comparison",
      title: d.title,
      description: d.intro ?? `${d.pick} is the pick. ${d.why}`,
      lead: d.intro ? prose(d.intro) : "",
      body: [
        `<section id="recommendation" data-look="card"><p><span class="badge on">Recommendation</span></p><h2>${esc(d.pick)}</h2>${prose(d.why)}</section>`,
        `<section id="comparison-table"><table class="compare"><thead><tr><td></td>${head}</tr></thead><tbody>${rows}</tbody></table>${links ? `<div class="phone-links"><h2>Links</h2><ul>${links}</ul></div>` : ""}</section>`,
      ].join("\n"),
      wide: true,
      style:
        "table.compare th{white-space:normal}td.pick{background:var(--accent)}.opt,.phone-links{display:none}" +
        "@media (max-width:34rem){table.compare,table.compare tbody,table.compare tr,table.compare th,table.compare td{display:block;width:auto}table.compare thead{display:none}" +
        "table.compare tr{border:1px solid var(--border);border-radius:var(--radius);margin-bottom:.75rem;overflow:hidden}table.compare th{background:var(--muted);color:var(--foreground)}" +
        "table.compare td:last-child{border-bottom:0}.opt{display:inline}.phone-links{display:block}}",
    });
  },
};
