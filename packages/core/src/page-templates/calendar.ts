// Events over dates (T-0240), as month grids with the events listed below, or as a list alone. The grid marks days; the words are in the list, so a phone can read them.
import { anchor, clock, esc, ids, longDate, MONTHS, page, prose, shortDate } from "./html";
import { date, link, list, object, oneOf, paragraphs, text, time } from "./schema";
import type { PageTemplate } from "./template";

interface Calendar {
  title: string;
  intro?: string;
  view?: "month" | "agenda";
  events: { date: string; title: string; endDate?: string; time?: string; place?: string; note?: string; link?: string }[];
}

/** More months than this and the grids are left out: the list still has everything. */
const MAX_MONTHS = 6;
const DAY_MS = 86_400_000;

/** Every day an event covers, at most 62 of them. */
function daysOf(e: { date: string; endDate?: string }): string[] {
  const from = Date.parse(`${e.date}T00:00:00Z`);
  const to = e.endDate ? Date.parse(`${e.endDate}T00:00:00Z`) : from;
  const days: string[] = [];
  for (let at = from; at <= to && days.length < 62; at += DAY_MS) days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

function grid(month: string, marked: Map<string, string>, id: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const lead = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cells: string[] = Array(lead).fill("<td></td>");
  for (let day = 1; day <= length; day++) {
    const at = marked.get(`${month}-${String(day).padStart(2, "0")}`);
    cells.push(at ? `<td class="has"><a href="#${at}">${day}<span aria-hidden="true">●</span></a></td>` : `<td>${day}</td>`);
  }
  while (cells.length % 7) cells.push("<td></td>");
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join("")}</tr>`);
  const head = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => `<th scope="col">${d}</th>`).join("");
  return `<section id="${id}"><h2>${MONTHS[number - 1]} ${year}</h2><table class="month"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></section>`;
}

export const CALENDAR: PageTemplate<Calendar> = {
  id: "calendar",
  title: "Calendar",
  useWhen: "Show several events on their dates, such as a schedule for a season, a course or a project, as a month view or an agenda.",
  suggestion: "A calendar of our practices: every Tuesday and Thursday next month",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(400),
      view: oneOf(["month", "agenda"], { description: '"month" shows month grids above the list; "agenda" is the list alone. Default "month"' }),
      events: list(
        object(
          {
            date: date(),
            title: text(120),
            endDate: date({ description: "Last day, for an event of several days, YYYY-MM-DD" }),
            time: time(),
            place: text(100),
            note: text(200),
            link: link(),
          },
          ["date", "title"],
        ),
        1,
        60,
      ),
    },
    ["title", "events"],
  ),
  example: {
    title: "Spring at the community garden",
    intro: "Everyone is welcome. Tools are provided.",
    view: "month",
    events: [
      { date: "2027-04-03", title: "Opening day", time: "10:00", place: "Main gate" },
      { date: "2027-04-10", title: "Seed swap", time: "11:00", note: "Bring what you have spare." },
      { date: "2027-04-17", endDate: "2027-04-18", title: "Build the raised beds", place: "North plot" },
      { date: "2027-05-08", title: "Plant sale", time: "09:30", link: "https://example.org/sale" },
    ],
  },
  check: (d) => d.events.flatMap((e, n) => (e.endDate && (e.endDate < e.date || daysOf(e).length >= 62) ? [`events[${n}].endDate: must be after date, and within 60 days of it`] : [])),
  render(d) {
    const id = ids(["agenda"]);
    const sorted = [...d.events].sort((a, b) => `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`));
    const byDay = new Map<string, typeof sorted>();
    for (const event of sorted) byDay.set(event.date, [...(byDay.get(event.date) ?? []), event]);
    const marked = new Map<string, string>();
    const dayIds = new Map([...byDay.keys()].map((day) => [day, id(`day-${day}`)]));
    for (const [day, events] of byDay) for (const event of events) for (const covered of daysOf(event)) if (!marked.has(covered)) marked.set(covered, dayIds.get(day)!);
    const months = [...new Set([...marked.keys()].sort().map((day) => day.slice(0, 7)))];
    const grids = d.view !== "agenda" && months.length <= MAX_MONTHS ? months.map((m) => grid(m, marked, id(`month-${m}`))) : [];
    const agenda = [...byDay].map(
      ([day, events]) =>
        `<section id="${dayIds.get(day)}" data-look="card"><h3>${esc(longDate(day))}</h3><ul class="rows">` +
        events
          .map(
            (e) =>
              `<li>${e.time ? `<span class="muted">${clock(e.time)}</span> ` : ""}<strong>${esc(e.title)}</strong>` +
              `${e.endDate && e.endDate !== e.date ? `<small class="muted">Until ${esc(shortDate(e.endDate))}</small>` : ""}` +
              `${e.place ? `<small class="muted">${esc(e.place)}</small>` : ""}${e.note ? `<small>${esc(e.note)}</small>` : ""}${e.link ? `<small>${anchor(e.link)}</small>` : ""}</li>`,
          )
          .join("") +
        `</ul></section>`,
    );
    return page({
      art: "calendar",
      title: d.title,
      description: d.intro ?? `${d.events.length} events from ${longDate(sorted[0]!.date)}.`,
      lead: d.intro ? prose(d.intro) : "",
      body: [...grids, `<section id="agenda"><h2>${grids.length ? "Events" : "Agenda"}</h2></section>`, ...agenda].join("\n"),
      style:
        "table.month{display:table;width:100%;table-layout:fixed}table.month th,table.month td{padding:.4rem 0;text-align:center}" +
        "td.has{background:var(--accent);font-weight:700}td.has a{display:block;text-decoration:none}td.has span{display:block;font-size:.5rem;color:var(--chart-1);line-height:1}" +
        "#agenda>h2{margin-bottom:.5rem}[data-look~=card]>h3{font-size:1.05rem}",
    });
  },
};
