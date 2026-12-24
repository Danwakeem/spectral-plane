// Explaining something (T-0240): a key-points box, sections with steps, and an optional bar chart drawn with <progress>, each number also written.
import { anchor, bullets, esc, ids, page, prose } from "./html";
import { amount, link, list, object, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface Explainer {
  title: string;
  intro?: string;
  keyPoints?: string[];
  sections: { heading: string; text: string; steps?: string[] }[];
  chart?: { title: string; unit?: string; bars: { label: string; value: number }[] };
  links?: { label: string; url: string }[];
}

export const EXPLAINER: PageTemplate<Explainer> = {
  id: "explainer",
  title: "Explainer",
  useWhen: "Explain a topic or how to do something: sections, numbered steps, a box of key points and an optional simple bar chart.",
  suggestion: "Explain how to make sourdough bread, step by step",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(400),
      keyPoints: list(text(160), 0, 6, { description: "The few things to remember" }),
      sections: list(
        object({ heading: text(100), text: paragraphs(1200, { description: "A blank line starts a new paragraph" }), steps: list(text(200), 0, 10) }, ["heading", "text"]),
        1,
        10,
      ),
      chart: object({ title: text(80), unit: text(12, { description: 'Written after each number, such as "%" or "kg"; no space needed' }), bars: list(object({ label: text(40), value: amount(0, 1_000_000_000) }, ["label", "value"]), 2, 10) }, ["title", "bars"]),
      links: list(object({ label: text(80), url: link() }, ["label", "url"]), 0, 8),
    },
    ["title", "sections"],
  ),
  example: {
    title: "Why bread rises",
    intro: "A short look at what yeast is doing in your dough.",
    keyPoints: ["Yeast eats sugar and gives off gas.", "Gluten traps the gas.", "Warmth speeds it up."],
    sections: [
      { heading: "The gas", text: "Yeast is a living fungus. As it feeds, it releases carbon dioxide.\n\nThe bubbles stretch the dough." },
      { heading: "How to proof dough", text: "Give it time and a warm spot.", steps: ["Knead until smooth.", "Cover the bowl.", "Wait until it has doubled."] },
    ],
    chart: { title: "Minutes to double in size", unit: "min", bars: [{ label: "Cold (10°C)", value: 240 }, { label: "Room (21°C)", value: 90 }, { label: "Warm (30°C)", value: 55 }] },
    links: [{ label: "More about yeast", url: "https://en.wikipedia.org/wiki/Baker%27s_yeast" }],
  },
  render(d) {
    const id = ids(["key-points", "chart", "links"]);
    const points = d.keyPoints ? `<section id="key-points" data-look="card"><h2>Key points</h2>${bullets(d.keyPoints)}</section>` : "";
    const sections = d.sections.map((s) => `<section id="${id(s.heading, "section")}"><h2>${esc(s.heading)}</h2>${prose(s.text)}${s.steps ? bullets(s.steps, "ol") : ""}</section>`);
    let chart = "";
    if (d.chart) {
      const unit = d.chart.unit ? (d.chart.unit === "%" ? "%" : ` ${esc(d.chart.unit)}`) : "";
      const max = Math.max(...d.chart.bars.map((b) => b.value)) || 1;
      chart =
        `<section id="chart" data-look="card"><h2>${esc(d.chart.title)}</h2><ul class="rows">` +
        d.chart.bars.map((b) => `<li><span>${esc(b.label)}</span> <strong>${esc(b.value)}${unit}</strong><progress max="${max}" value="${b.value}"></progress></li>`).join("") +
        `</ul></section>`;
    }
    const links = d.links ? `<section id="links"><h2>Read more</h2><ul>${d.links.map((l) => `<li>${anchor(l.url, l.label)}</li>`).join("")}</ul></section>` : "";
    return page({
      art: "explainer",
      title: d.title,
      description: d.intro ?? d.sections[0]!.text,
      lead: d.intro ? prose(d.intro) : "",
      body: [points, ...sections, chart, links].filter(Boolean).join("\n"),
      style: "progress{display:block;max-width:none}",
    });
  },
};
