// The small part of JSON Schema the page templates use (T-0240), and the one validator for it. A template's schema is what a model is shown and what is checked,
// so the two can't drift. No dependency: the subset is small, and the errors are worded for a model to act on in one retry (AP-003).
import { sdkRefusal } from "../sdk";

export type Schema =
  | { type: "string"; description?: string; maxLength?: number; enum?: readonly string[]; format?: "date" | "time" | "uri"; multiline?: true }
  | { type: "integer" | "number"; description?: string; minimum: number; maximum: number }
  | { type: "boolean"; description?: string }
  | { type: "array"; description?: string; items: Schema; minItems?: number; maxItems: number }
  | ObjectSchema;

export interface ObjectSchema {
  type: "object";
  description?: string;
  properties: Record<string, Schema>;
  required: readonly string[];
  additionalProperties: false;
}

type Extra = { description?: string };
export const text = (maxLength: number, extra: Extra = {}): Schema => ({ type: "string", maxLength, ...extra });
export const paragraphs = (maxLength: number, extra: Extra = {}): Schema => ({ type: "string", maxLength, multiline: true, ...extra });
export const oneOf = (values: readonly string[], extra: Extra = {}): Schema => ({ type: "string", enum: values, ...extra });
export const date = (extra: Extra = {}): Schema => ({ type: "string", format: "date", description: "YYYY-MM-DD", ...extra });
export const time = (extra: Extra = {}): Schema => ({ type: "string", format: "time", description: "24-hour HH:MM", ...extra });
export const link = (extra: Extra = {}): Schema => ({ type: "string", format: "uri", maxLength: 500, description: "An https: or mailto: address", ...extra });
export const whole = (minimum: number, maximum: number, extra: Extra = {}): Schema => ({ type: "integer", minimum, maximum, ...extra });
export const amount = (minimum: number, maximum: number, extra: Extra = {}): Schema => ({ type: "number", minimum, maximum, ...extra });
export const flag = (extra: Extra = {}): Schema => ({ type: "boolean", ...extra });
export const list = (items: Schema, minItems: number, maxItems: number, extra: Extra = {}): Schema => ({ type: "array", items, minItems, maxItems, ...extra });
export const object = (properties: Record<string, Schema>, required: readonly string[], extra: Extra = {}): ObjectSchema => ({ type: "object", properties, required, additionalProperties: false, ...extra });

/** Errors stop being collected here: a model fixes these, and the next try shows any others. */
export const MAX_ERRORS = 8;

/** An address that may be a link's target, written the way the URL parser writes it, or null. Only https: and mailto:, with no user name or password in it. */
export function safeLink(value: string): string | null {
  if (/[\u0000- \u007f-\u009f\\]/.test(value) || !/^(https:\/\/|mailto:)/i.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol === "mailto:") return url.pathname.includes("@") ? url.href : null;
  return url.protocol === "https:" && url.username === "" && url.password === "" ? url.href : null;
}

function realDate(value: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return false;
  const made = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])));
  return made.toISOString().slice(0, 10) === value && Number(parts[1]) >= 1900;
}

const show = (value: unknown) => {
  const written = JSON.stringify(value) ?? String(value);
  return written.length > 60 ? written.slice(0, 57) + "..." : written;
};

/** An empty optional value counts as left out: small models often send "" or null for a field they have nothing for. */
const absent = (value: unknown) => value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

function walk(schema: Schema, value: unknown, at: string, errors: string[]): unknown {
  const fail = (words: string) => {
    if (errors.length < MAX_ERRORS) errors.push(`${at || "data"}: ${words}`);
    return value;
  };
  switch (schema.type) {
    case "boolean":
      return typeof value === "boolean" ? value : fail(`must be true or false, not ${show(value)}`);
    case "integer":
    case "number": {
      const ok = typeof value === "number" && Number.isFinite(value) && (schema.type === "number" || Number.isInteger(value));
      if (!ok || (value as number) < schema.minimum || (value as number) > schema.maximum) {
        return fail(`must be a ${schema.type === "integer" ? "whole " : ""}number from ${schema.minimum} to ${schema.maximum}, written without quotes, not ${show(value)}`);
      }
      return value;
    }
    case "string": {
      if (typeof value !== "string") return fail(`must be text in quotes, not ${show(value)}`);
      let result = value.replace(/\r\n?/g, "\n");
      result = (schema.multiline ? result.replace(/\t/g, " ") : result.replace(/[\n\t\u2028\u2029]+/g, " ")).trim();
      if (result === "") return fail("must not be empty");
      if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(result) || !result.isWellFormed()) return fail("holds characters that cannot be shown; use plain text");
      if (schema.enum) return schema.enum.includes(result) ? result : fail(`must be one of ${schema.enum.map((e) => `"${e}"`).join(", ")}, not ${show(value)}`);
      if (schema.format === "date") return realDate(result) ? result : fail(`${show(value)} is not a date; write it as YYYY-MM-DD, for example 2027-03-14`);
      if (schema.format === "time") return /^([01]\d|2[0-3]):[0-5]\d$/.test(result) ? result : fail(`${show(value)} is not a time; write it as 24-hour HH:MM, for example 18:30`);
      const length = [...result].length;
      if (schema.maxLength !== undefined && length > schema.maxLength) return fail(`is ${length} characters; shorten it to at most ${schema.maxLength}`);
      // The publish check refuses a page that names the platform's own files in markup; say so here, at the field.
      if (sdkRefusal(`<p title="${result.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`)) return fail('may not name the platform\'s own files (such as "/_sdk/" or "@speck"); reword it');
      if (schema.format === "uri") return safeLink(result) ?? fail(`${show(value)} is not allowed as a link; use a full https:// address or a mailto: address`);
      return result;
    }
    case "array": {
      if (!Array.isArray(value)) return fail(`must be a list ([...]), not ${show(value)}`);
      if (value.length < (schema.minItems ?? 0)) return fail(`needs at least ${schema.minItems} item(s), it has ${value.length}`);
      if (value.length > schema.maxItems) return fail(`has ${value.length} items; keep at most ${schema.maxItems}`);
      return value.map((item, n) => walk(schema.items, item, `${at}[${n}]`, errors));
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return fail(`must be an object ({...}), not ${show(value)}`);
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties, key)) fail(`has no field ${show(key)}; its fields are ${Object.keys(schema.properties).join(", ")}`);
      }
      for (const [key, child] of Object.entries(schema.properties)) {
        const given = Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;
        const path = at ? `${at}.${key}` : key;
        if (!schema.required.includes(key) && absent(given)) continue;
        if (given === undefined || given === null) {
          if (errors.length < MAX_ERRORS) errors.push(`${path}: is required and is missing`);
          continue;
        }
        result[key] = walk(child, given, path, errors);
      }
      return result;
    }
  }
}

/** The data as it will be used (trimmed, empty optional fields left out), or what is wrong with it. */
export function checkSchema(schema: Schema, value: unknown): { ok: true; data: unknown } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const data = walk(schema, value, "", errors);
  return errors.length ? { ok: false, errors } : { ok: true, data };
}
