import type { SpaceData } from "@/lib/api";

/**
 * What a person may do on the Pages screen of a space, by their role (R-0026 §3). The server refuses the rest anyway; the screen does not offer it.
 * Pinning is for every role. The personal space has no role: the person may do everything there.
 */
export interface Can {
  /** Folders, and filing pages into them (also by drag and drop and the bulk bar's Move). */
  file: boolean;
  /** Making a page public or private, and letting visitors change its data. Not in a space that forbids public pages (T-0220): its pages cannot be public. */
  visibility: boolean;
  /** Archive and put back. */
  archive: boolean;
  /** Sharing one page with a person. */
  share: boolean;
  /** A new page from a template. */
  template: boolean;
  /** "Move to a space…": the person owns the pages here (Personal) or is Admin of this space, and there is a place to move them to. */
  moveSpace: boolean;
}

/** A place a page can be moved to: a shared space, or the personal space (`id` null). */
export interface MoveTarget {
  id: string | null;
  name: string;
  /** The person's own role there; null for Personal. */
  role: SpaceData["role"] | null;
}

/**
 * The places the server would take pages moved out of `current` (null: Personal): Personal, when the pages are in a space, and each space where the person is Contributor or
 * Admin, never the current one. A Viewer's space is no target. The server decides again; this is only what the dialog offers.
 */
export function moveTargets(spaces: SpaceData[], current: string | null): MoveTarget[] {
  const targets: MoveTarget[] = current === null ? [] : [{ id: null, name: "Personal", role: null }];
  for (const s of spaces) if (s.id !== current && (s.role === "contributor" || s.role === "admin")) targets.push({ id: s.id, name: s.name, role: s.role });
  return targets;
}

export const canIn = (space: SpaceData | null, spaces: SpaceData[] = []): Can => {
  const somewhere = moveTargets(spaces, space?.id ?? null).length > 0;
  return space === null
    ? { file: true, visibility: true, archive: true, share: true, template: true, moveSpace: somewhere }
    : { file: space.role !== "viewer", visibility: space.role !== "viewer" && space.publicPages, template: space.role !== "viewer", archive: space.role === "admin", share: space.role === "admin", moveSpace: space.role === "admin" && somewhere };
};

/** The address of the Pages screen: the personal space has no `space` at all; a shared one carries its id. `more` is the rest of the query (folder, q, tab). */
export function pagesAddress(space: string | null, more: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams();
  if (space !== null) params.set("space", space);
  for (const [name, value] of Object.entries(more)) if (value !== null && value !== undefined && value !== "") params.set(name, value);
  return params.size === 0 ? "/pages" : `/pages?${params}`;
}
