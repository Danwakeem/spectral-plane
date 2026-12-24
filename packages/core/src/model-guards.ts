// The two guards on what a model made (FDN-120, T-0257): pure functions over data that already passed its template's schema.
// 1. A link the person did not write is dropped; the words around it stay.
// 2. An event, trip or plan dated before today (the person's date) is not accepted.
// A model's answer is data: nothing in it is followed, and it never becomes HTML here.
import { longDate } from "./page-templates/html";
import { checkPageTemplateData, PAGE_TEMPLATES } from "./page-templates";
import type { Schema } from "./page-templates/schema";

// What is read as an address. An apostrophe is part of an address wherever it stands, on purpose: cutting at one could keep another
// page than the one written. Only the punctuation at the end of an address is taken off.
const SCHEMED = String.raw`(?:https?:\/\/|mailto:)[^\s<>"${"`"}]+`;
const WWW = String.raw`www\.[^\s<>"${"`"}]+`;
const EMAIL = String.raw`(?<![\p{L}\p{M}\p{N}._%+-])[\p{L}\p{M}\p{N}._%+-]+@(?:[\p{L}\p{M}\p{N}-]+\.)+\p{L}{2,}`;
/** A whole dotted name with any ending of two letters or more (or a punycode one), and its port. */
const NAME = String.raw`(?:[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}[\p{L}\p{M}]+)(?::\d+)?`;
// In the model's text a bare name counts only with a path after it; on the page it is plain text, not a link.
const IN_TEXT = String.raw`${SCHEMED}|${WWW}|${EMAIL}|(?<![\p{L}\p{M}\p{N}_@.-])${NAME}\/[^\s<>"${"`"}]*`;
// In the person's words an address is never taken out of a longer name: "www." must begin one, and an e-mail address must end one.
const IN_WORDS = String.raw`${SCHEMED}|(?<![\p{L}\p{M}\p{N}_@.-])${WWW}|${EMAIL}(?![\p{L}\p{M}\p{N}_-]|\.[\p{L}\p{N}])`;
/** A bare name, a port and what follows them: the whole of a word of the person's, or nothing. */
const BARE = new RegExp(String.raw`^${NAME}(?:[/?#].*)?$`, "u");

/** The address without the punctuation of the sentence around it. A closing bracket stays if the address opened it. */
function trimEnd(found: string): string {
  let address = found;
  for (;;) {
    const last = address.at(-1) ?? "";
    const opener = { ")": "(", "]": "[", "}": "{" }[last];
    if (opener ? address.split(opener).length >= address.split(last).length : !/[.,;:!?*'…。、！？（）’”»]/u.test(last)) return address;
    address = address.slice(0, -1);
  }
}

/**
 * An address as it is compared: the scheme and the host in lower case (the URL parser's spelling), path, query and fragment exactly
 * as written. An address with no scheme is taken as https:, and a bare e-mail address as mailto:. Null if it is no address.
 */
function comparable(written: string): string | null {
  let address = written.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(address)) address = `${/^[^/]*@/.test(address) ? "mailto:" : "https://"}${address}`;
  const mail = /^mailto:([^?]*)@([^@?]*)(.*)$/i.exec(address);
  if (mail) return `mailto:${mail[1]}@${mail[2]!.toLowerCase()}${mail[3]}`;
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

function addressesIn(words: string): Set<string> {
  const found = new Set<string>();
  const add = (written: string) => {
    const address = comparable(written);
    if (address) found.add(address);
  };
  for (const match of words.matchAll(new RegExp(IN_WORDS, "giu"))) add(trimEnd(match[0]));
  // Names with no scheme: judged a whole word at a time, so that no part of a longer run of characters is ever one.
  for (const word of words.split(/[\s<>"`“”«»「」、。（）]+/u)) {
    // A list written without spaces, unless the commas belong to a path or a query.
    for (const part of /[/?#]/.test(word) ? [word] : word.split(/[,;|]/)) {
      const bare = trimEnd(part.replace(/^[([{'‘*]+/u, ""));
      if (BARE.test(bare)) add(bare);
    }
  }
  return found;
}

/**
 * The text with every address the person did not write taken out. Taking one out can put another together from what was around it, so
 * it is done until nothing changes (each change makes the text shorter).
 */
function cleanText(value: string, written: Set<string>, dropped: string[]): string {
  const next = cleanOnce(value, written, dropped);
  return next === value ? value : cleanText(next, written, dropped);
}

/** One pass of it. A markdown link keeps its label. */
function cleanOnce(value: string, written: Set<string>, dropped: string[]): string {
  const before = dropped.length;
  const keeps = (address: string) => {
    const same = comparable(address);
    return same !== null && written.has(same);
  };
  const unlinked = value.replace(/\[([^\]\n]*)\]\(\s*([^)\s]+)\s*\)/g, (all, label: string, target: string) => {
    if (keeps(target)) return all;
    dropped.push(target);
    return label;
  });
  const cleaned = unlinked.replace(new RegExp(IN_TEXT, "giu"), (found: string) => {
    const address = trimEnd(found);
    if (keeps(address)) return found;
    dropped.push(address);
    return found.slice(address.length);
  });
  if (dropped.length === before) return value;
  // What is left of the place the address was in.
  return cleaned.replace(/\(\s*\)|\[\s*\]|<\s*>/g, "").replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:!?])/g, "$1").trim();
}

/** Stands where a required text, or a text in a list, held nothing but an address. */
const REMOVED = "(link removed)";
/** An object that needs the link it lost: it leaves its list. */
const GONE = Symbol("gone");

function dropLinks(schema: Schema, value: unknown, written: Set<string>, dropped: string[]): unknown {
  if (schema.type === "string") {
    if (schema.format === "uri") {
      const same = comparable(value as string);
      if (same !== null && written.has(same)) return value;
      dropped.push(value as string);
      return GONE;
    }
    if (schema.format || schema.enum) return value;
    return cleanText(value as string, written, dropped);
  }
  if (schema.type === "array") {
    // A text keeps its place in its list (a comparison has one value for each option).
    const items = (value as unknown[]).map((item) => dropLinks(schema.items, item, written, dropped));
    return items.filter((item) => item !== GONE).map((item) => (item === "" ? REMOVED : item));
  }
  if (schema.type !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = dropLinks(schema.properties[key]!, child, written, dropped);
    const required = schema.required.includes(key);
    if (next === GONE) {
      if (required) return GONE;
    } else if (next === "") {
      if (required) result[key] = REMOVED;
    } else {
      result[key] = next;
    }
  }
  return result;
}

/**
 * The fields that date an event, a trip or a plan, by template. `[]` is every item of a list. A calendar's `endDate` is never before
 * its `date` (the template checks that). A summary's `date` says when a report was made, which may well be past: not covered. The
 * other templates have no date.
 */
export const COVERED_DATES: Readonly<Record<string, readonly string[]>> = {
  rsvp: ["date", "replyBy"],
  trip: ["days[].date"],
  calendar: ["events[].date"],
};

function valuesAt(data: unknown, path: string): unknown[] {
  return path.split(".").reduce<unknown[]>(
    (found, step) => {
      const key = step.replace("[]", "");
      return found.flatMap((at) => {
        const next = (at as Record<string, unknown> | undefined)?.[key];
        return next === undefined ? [] : step.endsWith("[]") ? (next as unknown[]) : [next];
      });
    },
    [data],
  );
}

function pastDatesMessage(past: string[]): string {
  const named = [...new Set(past)].sort().slice(0, 3).map(longDate);
  const many = named.length > 1;
  return `${many ? "These dates have" : "This date has"} passed: ${named.join("; ")}. Which date${many ? "s" : ""} did you mean? Say ${many ? "them" : "it"} with the year.`;
}

export type Guarded = { ok: true; data: Record<string, unknown>; droppedLinks: string[] } | { ok: false; message: string };

/** The dates a template's data holds in the fields the date guard covers. */
export const datesOf = (templateId: string, data: unknown): string[] =>
  (COVERED_DATES[templateId] ?? []).flatMap((path) => valuesAt(data, path)).filter((day): day is string => typeof day === "string");

/**
 * `data` must have passed `checkPageTemplateData(templateId, …)`. `words` is what the person wrote, `today` their date (`personsDay`).
 * For a change to a page (T-0263), `kept` are the dates the page already held, which may stay though they have passed.
 */
export function guardTemplateData(templateId: string, data: Record<string, unknown>, words: string, today: string, kept: readonly string[] = []): Guarded {
  const template = PAGE_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return { ok: false, message: "no such template" };
  const past = datesOf(templateId, data).filter((day) => day < today && !kept.includes(day));
  if (past.length) return { ok: false, message: pastDatesMessage(past) };
  const droppedLinks: string[] = [];
  const cleaned = dropLinks(template.schema, data, addressesIn(words), droppedLinks);
  if (droppedLinks.length === 0) return { ok: true, data, droppedLinks };
  // Checked again: what is left must still be the template's data.
  const checked = checkPageTemplateData(templateId, cleaned);
  return checked.ok ? { ok: true, data: checked.data, droppedLinks } : { ok: false, message: "That page needs a link you did not give. Add the address to your words and try again." };
}
