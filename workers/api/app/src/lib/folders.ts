import type { FolderData } from "@/lib/api";

/** The most levels a folder may sit at (the server's rule: a folder at the top is level 1). */
export const DEPTH_MAX = 8;
/** The most pages and folders one move may name. */
export const MOVE_MAX = 100;

/** Walks are bounded, so a loop that should never be there could not hang the screen. */
const BOUND = 64;

export const byId = (folders: FolderData[]) => new Map(folders.map((f) => [f.id, f]));

/** The folder and its parents, from the top level down. Empty for the top level or an id that is not here. */
export function pathTo(folders: FolderData[], id: string | null): FolderData[] {
  const known = byId(folders);
  const path: FolderData[] = [];
  let at = id === null ? undefined : known.get(id);
  for (let i = 0; at !== undefined && i < BOUND; i++) {
    path.unshift(at);
    at = at.parentId === null ? undefined : known.get(at.parentId);
  }
  return path;
}

/** "Work / Plans", or "Pages" for the top level. */
export const pathLabel = (folders: FolderData[], id: string | null) => {
  const path = pathTo(folders, id);
  return path.length === 0 ? "Pages" : path.map((f) => f.name).join(" / ");
};

/** Whether folder `id` is `ancestor` or sits anywhere inside it. */
export function isWithin(folders: FolderData[], id: string | null, ancestor: string): boolean {
  return pathTo(folders, id).some((f) => f.id === ancestor);
}

/** The folders in the order a picker shows them: each followed by what is inside it, with how deep it is (0 at the top level). */
export function treeOrder(folders: FolderData[]): { folder: FolderData; depth: number }[] {
  const out: { folder: FolderData; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    if (depth >= DEPTH_MAX) return;
    for (const folder of folders.filter((f) => f.parentId === parent)) {
      out.push({ folder, depth });
      walk(folder.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export const itemKey = (kind: "page" | "folder", id: string) => `${kind}:${id}`;
/** The ids of one kind among keys made by `itemKey`. */
export const idsOf = (keys: Iterable<string>, kind: "page" | "folder") => [...keys].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1));
