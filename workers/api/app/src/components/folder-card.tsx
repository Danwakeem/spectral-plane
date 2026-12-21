import { useDraggable, useDroppable } from "@dnd-kit/core";
import { FolderIcon, FolderOpenIcon, MoreHorizontalIcon } from "lucide-react";
import { Link } from "react-router";
import { DragHandle, Tick } from "@/components/drag-handle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FolderData } from "@/lib/api";
import { cn } from "@/lib/utils";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A folder: a card with no picture. The whole card opens it (a stretched link, as a page card is), it takes whatever is dropped on it, and it
 * can be dragged itself. `blocked` while it is being moved or sits inside what is: nothing may be dropped there.
 */
export function FolderCard({
  folder,
  to,
  can,
  selected,
  blocked,
  onSelect,
  onRename,
  onMove,
  onDelete,
}: {
  folder: FolderData;
  /** The folder's address (it carries the space). */
  to: string;
  /** Whether the person may file things: a Viewer of a space only opens a folder. */
  can: boolean;
  selected: boolean;
  blocked: boolean;
  onSelect: (folder: FolderData, checked: boolean) => void;
  onRename: (folder: FolderData) => void;
  onMove: (folder: FolderData) => void;
  onDelete: (folder: FolderData) => void;
}) {
  const drag = useDraggable({ id: `folder:${folder.id}`, data: { label: `the folder ${folder.name}` }, disabled: !can });
  const drop = useDroppable({ id: `into:${folder.id}`, disabled: blocked || !can, data: { label: `the folder ${folder.name}` } });
  const setRef = (node: HTMLElement | null) => {
    drag.setNodeRef(node);
    drop.setNodeRef(node);
  };
  return (
    <Card
      ref={setRef}
      {...drag.listeners}
      data-folder-card={folder.id}
      className={cn(
        "page-card relative min-w-0 flex-row overflow-hidden items-center gap-1 p-2 pr-1 focus-within:ring-2 focus-within:ring-ring hover:shadow-md",
        drag.isDragging && "opacity-40",
        drop.isOver && "bg-accent ring-2 ring-primary",
        selected && "ring-2 ring-primary",
      )}
    >
      {can && <Tick label={`the folder ${folder.name}`} checked={selected} onChange={(checked) => onSelect(folder, checked)} />}
      <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
        {drop.isOver ? <FolderOpenIcon className="size-5" aria-hidden="true" /> : <FolderIcon className="size-5" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 px-2">
        <h3 className="truncate font-heading text-sm leading-snug font-medium">
          <Link to={to} className="outline-none after:absolute after:inset-0 after:z-0 after:content-['']">
            {folder.name}
            <span className="sr-only top-0 left-0"> (folder)</span>
          </Link>
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {folder.pages === 0 && folder.folders === 0 ? "Empty" : [folder.folders > 0 ? plural(folder.folders, "folder", "folders") : null, folder.pages > 0 ? plural(folder.pages, "page", "pages") : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      {can && <DragHandle label={`the folder ${folder.name}`} attributes={drag.attributes} setRef={drag.setActivatorNodeRef} />}
      {can && <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative z-10 size-10 shrink-0 text-muted-foreground md:size-8" aria-label={`Actions for the folder ${folder.name}`}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => onRename(folder)}>Rename</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onMove(folder)}>Move to…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onDelete(folder)}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
    </Card>
  );
}
