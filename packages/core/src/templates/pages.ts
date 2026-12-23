// The nine page templates (T-0240) as copyable templates (T-0242, the founder's go-ahead of 2026-12-23): each is its own example, written by the same
// renderer, so a copy on Browse cannot drift from what the page template draws. Only the words on the Browse screen are written here.
import { PAGE_TEMPLATES, renderPageTemplate } from "../page-templates";
import type { Template, TemplateCategory } from "./index";

/** Where each card stands, and one plain line for it. A page template's own `useWhen` is written for a model choosing, not for a person. */
const WORDS: Record<string, { category: TemplateCategory; description: string; note?: string; spaceNote?: string; version?: number }> = {
  rsvp: {
    version: 3,
    category: "Events",
    description: "Invite people to a party or dinner and see who is coming.",
    note: "To collect answers, the page has to be public, with “Anyone with the link can change its data” ticked.",
    spaceNote: "Your copy starts private to the space, and answers are not collected there. To collect them, make the page public afterwards, where the space allows it, with “Anyone with the link can change its data” turned on.",
  },
  trip: { category: "Planning", description: "A trip day by day, with who is going and what to pack." },
  calendar: { category: "Events", description: "Several events on their dates, as a month view or a list." },
  quiz: { version: 2, category: "Fun", description: "Questions with choices, and a score at the end." },
  explainer: { category: "Explain and share", description: "Explain a topic or how to do something, step by step." },
  plan: { category: "Planning", description: "The stages of a bigger plan, with where you are now." },
  summary: { category: "Explain and share", description: "A short report: a headline, key numbers and a few sections." },
  comparison: { version: 2, category: "Explain and share", description: "Compare a few options and say which one you would pick." },
  list: { version: 3, category: "Planning", description: "A checklist, a packing list or your ranked favourites." },
};

export const PAGES: readonly Template[] = PAGE_TEMPLATES.map(({ id, title, example }) => {
  const made = renderPageTemplate(id, example);
  // An example that does not pass its own template is a fault in this repository, and the tests load this list.
  if (!made.ok) throw new Error(`the ${id} example does not pass: ${made.errors.join("; ")}`);
  return { id, title, version: 1, ...WORDS[id]!, pageTitle: made.title, html: made.html, slotsAt: () => made.slots };
});
