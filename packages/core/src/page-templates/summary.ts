// A short report (T-0240): a headline, a few numbers, sections.
import { anchor, bullets, esc, ids, longDate, page, prose } from "./html";
import { date, link, list, object, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface Summary {
  title: string;
  headline: string;
  date?: string;
  numbers?: { label: string; value: string; note?: string }[];
  sections: { heading: string; text?: string; points?: string[] }[];
  links?: { label: string; url: string }[];
}

export const SUMMARY: PageTemplate<Summary> = {
  id: "summary",
  title: "Summary",
  useWhen: "A short report or update: one headline, a few key numbers, and sections of text or bullet points.",
  suggestion: "A short report on how our garden project went this month",
  schema: object(
    {
      title: text(100),
      headline: text(200, { description: "The one sentence that matters most" }),
      date: date(),
      numbers: list(object({ label: text(40), value: text(16, { description: 'Short, such as "42%" or "$1,200"' }), note: text(60) }, ["label", "value"]), 0, 6),
      sections: list(object({ heading: text(80), text: paragraphs(1000), points: list(text(200), 0, 10) }, ["heading"]), 1, 8),
      links: list(object({ label: text(80), url: link() }, ["label", "url"]), 0, 8),
    },
    ["title", "headline", "sections"],
  ),
  example: {
    title: "March at the bakery",
    headline: "Sales rose and the new sourdough sold out most days.",
    date: "2027-04-01",
    numbers: [
      { label: "Sales", value: "$18,400", note: "up 9% on February" },
      { label: "Loaves sold", value: "2,310" },
      { label: "New regulars", value: "37" },
    ],
    sections: [
      { heading: "What went well", points: ["Sourdough sold out on 22 days.", "The Saturday queue moved faster with a second till."] },
      { heading: "What to fix", text: "We ran out of flour twice. Order a week earlier from now on." },
    ],
    links: [{ label: "Our website", url: "https://example.com/" }],
  },
  check: (d) => d.sections.flatMap((s, n) => (s.text || s.points ? [] : [`sections[${n}]: give it text, points or both`])),
  render(d) {
    const id = ids(["numbers", "links"]);
    const numbers = d.numbers
      ? `<section id="numbers"><dl data-look="stats">${d.numbers.map((n) => `<div><dt>${esc(n.label)}</dt><dd>${esc(n.value)}${n.note ? `<small>${esc(n.note)}</small>` : ""}</dd></div>`).join("")}</dl></section>`
      : "";
    const sections = d.sections.map((s) => `<section id="${id(s.heading, "section")}"><h2>${esc(s.heading)}</h2>${s.text ? prose(s.text) : ""}${s.points ? bullets(s.points) : ""}</section>`);
    const links = d.links ? `<section id="links"><h2>Links</h2><ul>${d.links.map((l) => `<li>${anchor(l.url, l.label)}</li>`).join("")}</ul></section>` : "";
    return page({
      art: "summary",
      title: d.title,
      description: d.headline,
      lead: `<p>${esc(d.headline)}</p>${d.date ? `<p class="muted">${esc(longDate(d.date))}</p>` : ""}`,
      body: [numbers, ...sections, links].filter(Boolean).join("\n"),
    });
  },
};
