// Changing a template's data a piece at a time (T-0240): "change the date" is one edit, checked like the first data, not a new page written by hand.

/** `path` is field names and item numbers joined by dots, counting from 0: "date", "days.0.title", "days.1.events". */
export type DataEdit =
  /** Set a field; a value of null removes an optional one. */
  | { op: "set"; path: string; value: unknown }
  /** Add an item to the list at `path`, at the end or before item `index`. */
  | { op: "add"; path: string; value: unknown; index?: number }
  /** Change item `index` of the list at `path`: an object's given fields are set on the item, anything else replaces it. */
  | { op: "change"; path: string; index: number; value: unknown }
  | { op: "remove"; path: string; index: number };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A changed copy of `data` (not yet checked), or why the edit can't be made. */
export function applyDataEdit(data: Record<string, unknown>, edit: unknown): { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] } {
  const no = (words: string) => ({ ok: false as const, errors: [words] });
  if (!isObject(edit)) return no('edit: must be {"op", "path", ...}');
  const { op, path, value, index } = edit;
  if (op !== "set" && op !== "add" && op !== "change" && op !== "remove") return no('edit.op: must be "set", "add", "change" or "remove"');
  if (typeof path !== "string" || path === "") return no('edit.path: must name a field, such as "date" or "days.0.events"');
  const parts = path.split(".");
  if (parts.some((p) => p === "__proto__" || p === "constructor" || p === "prototype")) return no("edit.path: no such field");
  if ((op === "set" || op === "add" || op === "change") && value === undefined) return no("edit.value: is required");

  const copy = structuredClone(data);
  let parent: any = copy;
  for (const [n, part] of parts.slice(0, -1).entries()) {
    if (!(Array.isArray(parent) ? /^\d+$/.test(part) && Number(part) < parent.length : Object.hasOwn(parent, part))) {
      // A field that was left out: made as we go, and the check says if it does not belong.
      if (Array.isArray(parent) || /^\d+$/.test(part)) return no(`edit.path: there is no "${parts.slice(0, n + 1).join(".")}"`);
      parent[part] = {};
    }
    parent = parent[part];
    if (typeof parent !== "object" || parent === null) return no(`edit.path: "${parts.slice(0, n + 1).join(".")}" holds nothing to go into`);
  }
  const last = parts.at(-1)!;
  if (Array.isArray(parent) && !(/^\d+$/.test(last) && Number(last) < parent.length)) return no(`edit.path: there is no item "${path}"`);

  if (op === "set") {
    if (value === null && !Array.isArray(parent)) delete parent[last];
    else parent[last] = value;
    return { ok: true, data: copy };
  }
  if (op === "add" && !Object.hasOwn(parent, last)) parent[last] = [];
  const items = parent[last];
  if (!Array.isArray(items)) return no(`edit.path: "${path}" is not a list`);
  if (op === "add") {
    const at = index ?? items.length;
    if (!Number.isInteger(at) || (at as number) < 0 || (at as number) > items.length) return no(`edit.index: must be from 0 to ${items.length}`);
    items.splice(at as number, 0, value);
    return { ok: true, data: copy };
  }
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= items.length) {
    return no(items.length ? `edit.index: must be from 0 to ${items.length - 1}` : `edit.index: "${path}" is empty`);
  }
  const i = index as number;
  if (op === "remove") items.splice(i, 1);
  else items[i] = isObject(items[i]) && isObject(value) ? { ...items[i], ...value } : value;
  return { ok: true, data: copy };
}
