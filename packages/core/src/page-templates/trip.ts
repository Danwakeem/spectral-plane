// A trip plan (T-0240): days with what happens in them, who is going, and lists of what to pack and to do.
import { anchor, bullets, card, clock, esc, ids, longDate, page, prose, shortDate } from "./html";
import { date, link, list, object, paragraphs, text, time } from "./schema";
import type { PageTemplate } from "./template";

interface Trip {
  title: string;
  where?: string;
  summary?: string;
  who?: string[];
  days: { title: string; date?: string; events?: { what: string; time?: string; place?: string; note?: string; link?: string }[] }[];
  packing?: string[];
  todo?: string[];
}

export const TRIP: PageTemplate<Trip> = {
  id: "trip",
  title: "Trip plan",
  useWhen: "Plan a trip with others: day by day events and places, who is going, and a packing or to-do list.",
  suggestion: "A plan for a weekend trip to the coast, with a packing list",
  schema: object(
    {
      title: text(100),
      where: text(100, { description: "Destination" }),
      summary: paragraphs(500),
      who: list(text(60), 0, 20, { description: "Names of the people going" }),
      days: list(
        object(
          {
            title: text(80, { description: "What the day is about" }),
            date: date(),
            events: list(object({ what: text(120), time: time(), place: text(100), note: text(200), link: link() }, ["what"]), 0, 10),
          },
          ["title"],
        ),
        1,
        21,
      ),
      packing: list(text(80), 0, 30),
      todo: list(text(120), 0, 30, { description: "Things to sort out before going" }),
    },
    ["title", "days"],
  ),
  example: {
    title: "Weekend in Lisbon",
    where: "Lisbon, Portugal",
    summary: "Three easy days: old streets, good food and one day by the sea.",
    who: ["Ana", "Ben", "Chi"],
    days: [
      { title: "Arrive and wander", date: "2027-05-14", events: [{ what: "Land at the airport", time: "11:20" }, { what: "Walk through Alfama", time: "16:00", place: "Alfama", note: "Bring comfortable shoes." }] },
      { title: "Sintra day trip", date: "2027-05-15", events: [{ what: "Train to Sintra", time: "09:00", place: "Rossio station", link: "https://www.cp.pt/" }, { what: "Pena Palace", time: "11:00" }] },
      { title: "Beach, then home", date: "2027-05-16", events: [{ what: "Cascais beach" }, { what: "Flight home", time: "19:45" }] },
    ],
    packing: ["Passport", "Sunscreen", "Swimsuit"],
    todo: ["Book the flat", "Check in online"],
  },
  render(d) {
    const id = ids(["overview", "todo", "packing"]);
    const dates = d.days.map((day) => day.date).filter((x): x is string => !!x).sort();
    const span = dates.length ? (dates[0] === dates.at(-1) ? longDate(dates[0]!) : `${longDate(dates[0]!)} to ${longDate(dates.at(-1)!)}`) : "";
    const top = [d.summary ? prose(d.summary) : "", d.who ? `<p><strong>Who:</strong> ${d.who.map(esc).join(", ")}</p>` : ""].join("");
    const days = d.days.map((day, n) => {
      const events = (day.events ?? [])
        .map(
          (e) =>
            `<li>${e.time ? `<time>${clock(e.time)}</time>` : ""}<strong>${esc(e.what)}</strong>` +
            `${e.place ? `<br><span class="muted">${esc(e.place)}</span>` : ""}${e.note ? `<br>${esc(e.note)}` : ""}${e.link ? `<br>${anchor(e.link)}` : ""}</li>`,
        )
        .join("");
      const when = day.date ? shortDate(day.date) : `Day ${n + 1}`;
      return (
        `<section id="${id(day.date ? `day-${day.date}` : day.title, "day")}" data-look="card"><p class="muted">${esc(when)}</p><h2>${esc(day.title)}</h2>` +
        (events ? `<ol data-look="timeline">${events}</ol>` : "") +
        `</section>`
      );
    });
    const lists = [d.todo ? card("todo", "To do", bullets(d.todo)) : "", d.packing ? card("packing", "Packing", bullets(d.packing)) : ""];
    return page({
      art: "trip",
      title: d.title,
      description: d.summary ?? `${d.days.length} days${d.where ? ` in ${d.where}` : ""}.`,
      lead: [d.where ? `<p>${esc(d.where)}</p>` : "", span ? `<p class="muted">${esc(span)}</p>` : ""].join(""),
      body: [top ? `<section id="overview">${top}</section>` : "", ...days, ...lists].filter(Boolean).join("\n"),
    });
  },
};
