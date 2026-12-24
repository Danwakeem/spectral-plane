// A higher plan as stages and items, one of them "you are here" (T-0240): how one task or pull request fits the whole.
import { anchor, esc, ids, page, prose } from "./html";
import { link, list, object, oneOf, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface Plan {
  title: string;
  goal?: string;
  stages: { title: string; items: { title: string; status: "done" | "here" | "next" | "later"; note?: string; link?: string }[] }[];
}

const WORDS = { done: "✓ Done", here: "You are here", next: "Next", later: "Later" } as const;

export const PLAN: PageTemplate<Plan> = {
  id: "plan",
  title: "Plan",
  useWhen: "Show a bigger plan as stages and items, with one marked “you are here”, so a task or pull request can be seen inside the whole.",
  suggestion: "A plan for Saturday’s move, showing where we are now",
  schema: object(
    {
      title: text(100),
      goal: paragraphs(400, { description: "What the whole plan is for" }),
      stages: list(
        object(
          {
            title: text(80),
            items: list(
              object(
                {
                  title: text(120),
                  status: oneOf(["done", "here", "next", "later"], { description: 'Exactly one item in the whole plan is "here"' }),
                  note: text(300),
                  link: link({ description: "For example the pull request: an https: address" }),
                },
                ["title", "status"],
              ),
              1,
              10,
            ),
          },
          ["title", "items"],
        ),
        1,
        8,
      ),
    },
    ["title", "stages"],
  ),
  example: {
    title: "Launching the new website",
    goal: "A faster site that the team can edit without a developer.",
    stages: [
      { title: "Design", items: [{ title: "Collect what people need", status: "done" }, { title: "Agree the look", status: "done" }] },
      {
        title: "Build",
        items: [
          { title: "Move the pages over", status: "done" },
          { title: "Add the contact form", status: "here", note: "This pull request: the form and its spam check.", link: "https://github.com/example/site/pull/42" },
          { title: "Write redirects for old addresses", status: "next" },
        ],
      },
      { title: "Launch", items: [{ title: "Point the domain at the new site", status: "later" }, { title: "Watch for broken links", status: "later" }] },
    ],
  },
  check(d) {
    const here = d.stages.flatMap((s) => s.items).filter((i) => i.status === "here").length;
    return here === 1 ? [] : [`stages: exactly one item must have status "here", ${here} have it`];
  },
  render(d) {
    const id = ids(["where-we-are"]);
    const items = d.stages.flatMap((s) => s.items);
    const done = items.filter((i) => i.status === "done").length;
    const current = d.stages.findIndex((s) => s.items.some((i) => i.status === "here"));
    const here = items.find((i) => i.status === "here")!;
    const where =
      `<section id="where-we-are" data-look="card"><p><span class="badge on">You are here</span></p><p><strong>${esc(here.title)}</strong><br>` +
      `<span class="muted">Stage ${current + 1} of ${d.stages.length}: ${esc(d.stages[current]!.title)}</span></p>` +
      `<progress max="${items.length}" value="${done}"></progress><p class="muted">${done} of ${items.length} done</p></section>`;
    const stages = d.stages.map(
      (s, n) =>
        `<section id="${id(s.title, "stage")}" class="${n === current ? "stage current" : "stage"}"><h2><span class="muted">${n + 1}.</span> ${esc(s.title)}</h2><ol class="rows">` +
        s.items
          .map(
            (i) =>
              `<li class="${i.status}"><span class="badge${i.status === "here" ? " on" : ""}">${WORDS[i.status]}</span> <strong>${esc(i.title)}</strong>` +
              `${i.note ? `<small class="muted">${esc(i.note)}</small>` : ""}${i.link ? `<small>${anchor(i.link)}</small>` : ""}</li>`,
          )
          .join("") +
        `</ol></section>`,
    );
    return page({
      art: "plan",
      title: d.title,
      description: d.goal ?? `A plan in ${d.stages.length} stages.`,
      lead: d.goal ? prose(d.goal) : "",
      body: [where, ...stages].join("\n"),
      style:
        ".stage{border-inline-start:3px solid var(--border);padding-inline-start:1rem;margin-bottom:1.5rem}.stage.current{border-color:var(--chart-1)}.stage>h2{margin:0 0 .25rem!important}" +
        "li.here{background:var(--accent);border-radius:var(--radius);padding-inline:.6rem!important}li.done>strong{font-weight:400;color:var(--muted-foreground)}li strong{margin-inline-start:.25rem}",
    });
  },
};
