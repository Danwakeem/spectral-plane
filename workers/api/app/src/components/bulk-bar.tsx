// The bar of ticked items on Pages (T-0135, T-0141). One list of actions feeds both layouts, so they cannot drift apart: on a phone
// (below md) one "Actions" menu holds all of them; from md up they are buttons in a row, with the pin actions under "More".
// The two layouts are switched by CSS only (Tailwind breakpoint classes), never by measuring the window.
import type { ReactNode } from "react";
import { ArchiveIcon, ArrowRightLeftIcon, EyeIcon, EyeOffIcon, FolderInputIcon, PinIcon, PinOffIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type BarAction = {
  id: string;
  label: string;
  icon: ReactNode;
  /** Actions of one group sit together; the phone menu puts a separator between groups. */
  group: "move" | "visibility" | "pin" | "archive";
  disabled: boolean;
  destructive?: boolean;
  /** On wide screens: a button in the row, or (more) under the More menu. */
  more?: boolean;
  run: () => void;
};

export type BarInput = {
  tab: "published" | "archived";
  working: boolean;
  /** What the person's role allows (a shared space): an action it does not allow is not in the bar at all. */
  can: { file: boolean; visibility: boolean; archive: boolean; moveSpace: boolean };
  counts: { toPublic: number; toPrivate: number; inTab: number; toPin: number; toUnpin: number; toRestore: number; toMoveSpace: number };
  onMove: () => void;
  onMoveSpace: () => void;
  onPublic: () => void;
  onPrivate: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onPin: () => void;
  onUnpin: () => void;
};

/** Every action the bar offers in this view, in order, with the label, the rule for being disabled and what it runs. */
export function barActions(i: BarInput): BarAction[] {
  const { counts: c, working } = i;
  const list: BarAction[] = i.can.file ? [{ id: "move", label: "Move to…", icon: <FolderInputIcon />, group: "move", disabled: false, run: i.onMove }] : [];
  // Only published pages move between spaces, and only where the screen says the move can succeed.
  if (i.tab === "published" && i.can.moveSpace) list.push({ id: "move-space", label: "Move to a space…", icon: <ArrowRightLeftIcon />, group: "move", disabled: working || c.toMoveSpace === 0, run: i.onMoveSpace });
  if (i.tab === "published" && i.can.visibility) {
    list.push(
      { id: "public", label: "Make public…", icon: <EyeIcon />, group: "visibility", disabled: working || c.toPublic === 0, run: i.onPublic },
      { id: "private", label: "Make private", icon: <EyeOffIcon />, group: "visibility", disabled: working || c.toPrivate === 0, run: i.onPrivate },
    );
  }
  list.push(
    { id: "pin", label: "Pin", icon: <PinIcon />, group: "pin", more: true, disabled: working || c.toPin === 0, run: i.onPin },
    { id: "unpin", label: "Unpin", icon: <PinOffIcon />, group: "pin", more: true, disabled: working || c.toUnpin === 0, run: i.onUnpin },
  );
  if (!i.can.archive) return list;
  if (i.tab === "published") list.push({ id: "archive", label: "Archive…", icon: <ArchiveIcon />, group: "archive", destructive: true, disabled: working || c.inTab === 0, run: i.onArchive });
  else list.push({ id: "restore", label: "Restore", icon: <RotateCcwIcon />, group: "archive", disabled: working || c.toRestore === 0, run: i.onRestore });
  return list;
}

export function BulkBar({ selected, input, onClear }: { selected: number; input: BarInput; onClear: () => void }) {
  const actions = barActions(input);
  const row = actions.filter((a) => !a.more);
  const more = actions.filter((a) => a.more);
  return (
    <div role="region" aria-label="Selected items" className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-3 shadow-lg max-md:flex-nowrap">
      <p role="status" className="mr-auto text-sm font-medium whitespace-nowrap">{selected} selected</p>

      {/* Phone: one menu holding every action. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="h-10 md:hidden" aria-label="Actions for the selected items">Actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {actions.map((a, n) => (
            <div key={a.id} className="contents">
              {n > 0 && actions[n - 1]?.group !== a.group && <DropdownMenuSeparator />}
              <DropdownMenuItem className="max-md:min-h-10" variant={a.destructive ? "destructive" : "default"} disabled={a.disabled} onSelect={a.run}>{a.icon}{a.label}</DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Wide: the same actions as buttons, the pin ones under More. */}
      {row.map((a) => (
        <Button key={a.id} size="sm" variant={a.id === "move" ? "default" : "outline"} className="max-md:hidden" disabled={a.disabled} onClick={a.run}>{a.label}</Button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="max-md:hidden" disabled={input.working} aria-label="More actions for the selected pages">More</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {more.map((a) => (
            <DropdownMenuItem key={a.id} disabled={a.disabled} onSelect={a.run}>{a.icon}{a.label}</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button size="sm" variant="ghost" className="max-md:h-10" onClick={onClear}>Clear</Button>
    </div>
  );
}
