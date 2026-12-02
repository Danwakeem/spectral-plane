import { CapabilityError, invalid } from "./errors.js";

export const MAX_TITLE_CODE_POINTS = 200;
export const MAX_HTML_BYTES = 1_048_576;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export function validateTitle(value: unknown): string {
  if (typeof value !== "string") throw invalid("title must be a string");
  const title = value.trim();
  if (title === "") throw invalid("title must not be empty");
  // A code point is at most two UTF-16 units, so the first test avoids spreading huge input.
  if (title.length > MAX_TITLE_CODE_POINTS * 2 || [...title].length > MAX_TITLE_CODE_POINTS) {
    throw invalid(`title must be at most ${MAX_TITLE_CODE_POINTS} characters`);
  }
  if (!title.isWellFormed()) throw invalid("title must not contain unpaired surrogates");
  return title;
}

export function validateHtml(value: unknown): string {
  if (typeof value !== "string") throw invalid("html must be a string");
  if (value === "") throw invalid("html must not be empty");
  if (Buffer.byteLength(value, "utf8") > MAX_HTML_BYTES) {
    throw new CapabilityError("too_large", `html must be at most ${MAX_HTML_BYTES} bytes`);
  }
  // Unpaired surrogates have no UTF-8 encoding, so they could not be stored unchanged.
  if (!value.isWellFormed()) throw invalid("html must not contain unpaired surrogates");
  return value;
}

export function validatePositiveInteger(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw invalid(`${name} must be an integer >= 1`);
  }
  return value;
}

export function validateLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_LIMIT;
  const limit = validatePositiveInteger(value, "limit");
  if (limit > MAX_LIMIT) throw invalid(`limit must be at most ${MAX_LIMIT}`);
  return limit;
}

export function validateId(value: unknown): string {
  if (typeof value !== "string") throw invalid("id must be a string");
  return value;
}
