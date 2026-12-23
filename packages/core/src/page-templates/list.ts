// A checklist or ranked list (T-0240), with optional group headings. Ticks are written by the maker: the page saves nothing.
import { anchor, esc, ids, page, prose } from "./html";
import { flag, link, list, object, oneOf, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface List {
  title: string;
  intro?: string;
  kind?: "checklist" | "ranked";
  items: { text: string; group?: string; note?: string; done?: boolean; link?: string }[];
}

export const LIST: PageTemplate<List> = {
  id: "list",
  title: "List",
  useWhen: "A checklist, packing list, menu or ranked list of favourites, optionally in groups.",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(400),
      kind: oneOf(["checklist", "ranked"], { description: 'Default "checklist"' }),
      items: list(
        object(
          {
            text: text(150),
            group: text(60, { description: "Items with the same group are shown together under it" }),
            note: text(200),
            done: flag({ description: "Already ticked off (checklist only)" }),
            link: link(),
          },
          ["text"],
        ),
        1,
        60,
      ),
    },
    ["title", "items"],
  ),
  example: {
    title: "Camping checklist",
    intro: "For two nights.",
    kind: "checklist",
    items: [
      { text: "Tent and pegs", group: "Sleeping", done: true },
      { text: "Sleeping bags", group: "Sleeping" },
      { text: "Stove and gas", group: "Cooking", note: "Check the gas is not empty." },
      { text: "Coffee", group: "Cooking" },
      { text: "Site booking", group: "Before you go", link: "https://example.com/booking", done: true },
    ],
  },
  render(d) {
    const id = ids();
    const ranked = d.kind === "ranked";
    const groups = new Map<string, List["items"]>();
    for (const item of d.items) groups.set(item.group ?? "", [...(groups.get(item.group ?? "") ?? []), item]);
    let rank = 0;
    const sections = [...groups].map(([group, items]) => {
      const rows = items
        .map((i) => {
          const mark = ranked ? `<span class="mark">${++rank}.</span>` : `<span class="tick" role="img" aria-label="${i.done ? "Done" : "Not done"}"></span>`;
          return `<li class="${!ranked && i.done ? "done" : "open"}">${mark}<div><strong>${esc(i.text)}</strong>${i.note ? `<small class="muted">${esc(i.note)}</small>` : ""}${i.link ? `<small>${anchor(i.link)}</small>` : ""}</div></li>`;
        })
        .join("");
      return `<section id="${id(group || "items", "group")}" data-look="card">${group ? `<h2>${esc(group)}</h2>` : ""}<ul class="rows">${rows}</ul></section>`;
    });
    const done = d.items.filter((i) => i.done).length;
    return page({
      art: "list",
      title: d.title,
      description: d.intro ?? `A list of ${d.items.length} items.`,
      lead: (d.intro ? prose(d.intro) : "") + (ranked ? "" : `<p class="muted">${done} of ${d.items.length} done</p><progress max="${d.items.length}" value="${done}"></progress>`),
      body: sections.join("\n"),
      style: "header,section{overflow-wrap:anywhere}.rows>li>div{min-width:0}.rows>li{display:flex;gap:.75rem;align-items:flex-start}.mark{flex:none;font-family:var(--look-font-mono);min-width:1.75rem;font-size:1.25rem;line-height:1.3;color:var(--tint)}.tick{box-sizing:border-box;flex:none;width:1.4375rem;height:1.4375rem;margin-top:.09375rem;border:2px solid var(--muted-foreground);border-radius:.3rem;position:relative;print-color-adjust:exact}li.done .tick{background:var(--tint);border-color:var(--tint)}li.done .tick::after{content:\"\";position:absolute;left:.375rem;top:.125rem;width:.375rem;height:.75rem;border:solid var(--background);border-width:0 3px 3px 0;transform:rotate(45deg)}li.done strong{text-decoration:line-through;font-weight:400;color:var(--muted-foreground)}",
    });
  },
};
