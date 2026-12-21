import { useState } from "react";
import { FolderIcon, HomeIcon } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Change, FolderData } from "@/lib/api";
import { DEPTH_MAX, isWithin, pathLabel, treeOrder } from "@/lib/folders";
import { cn } from "@/lib/utils";

/** What the server said when it refused: its own fixed words for a folder (never the request's text), or ours. */
export const refusedWords = (done: Change, fallback: string) => (done.ok ? "" : (done.message ?? fallback));

/** One dialog's frame: shown while mounted, so what is typed or said in it starts fresh each time it opens. */
export function Frame({ title, description, onClose, children }: { title: string; description: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const Said = ({ words }: { words: string | null }) => (words === null ? null : <p role="alert" className="text-sm text-destructive">{words}</p>);

/** Makes a folder (inside `parent`, null: at the top) or renames one: a name, asked once. `run` answers; on success the screen closes this. */
export function NameDialog({ title, description, initial, action, run, onClose, label = "Folder name" }: { title: string; description: React.ReactNode; initial: string; action: string; run: (name: string) => Promise<Change>; onClose: () => void; label?: string }) {
  const [name, setName] = useState(initial);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const done = await run(name);
    setBusy(false);
    if (done.ok) onClose();
    else setSaid(refusedWords(done, "Nothing was changed. Please try again."));
  }
  return (
    <Frame title={title} description={description} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <label htmlFor="folder-name" className="sr-only">{label}</label>
        <Input id="folder-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="off" autoFocus />
        <Said words={said} />
        <AlertDialogFooter>
          <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
          <Button type="submit" disabled={busy || name.trim() === ""}>{action}</Button>
        </AlertDialogFooter>
      </form>
    </Frame>
  );
}

/** The question before a folder goes: its contents move up, they are not deleted. */
export function DeleteFolderDialog({ folder, folders, run, onClose }: { folder: FolderData; folders: FolderData[]; run: () => Promise<Change>; onClose: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const up = folder.parentId === null ? "Home" : `“${pathLabel(folders, folder.parentId)}”`;
  async function submit() {
    setBusy(true);
    const done = await run();
    setBusy(false);
    if (done.ok) onClose();
    else setSaid(refusedWords(done, "Nothing was changed. Please try again."));
  }
  return (
    <Frame
      title="Delete this folder?"
      description={`“${folder.name}” goes. Nothing in it is deleted: its ${folder.pages === 1 ? "page" : "pages"} and folders move up to ${up}, and every page stays at its link.`}
      onClose={onClose}
    >
      <Said words={said} />
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button variant="destructive" disabled={busy} onClick={() => void submit()}>Delete folder</Button>
      </AlertDialogFooter>
    </Frame>
  );
}

const INDENT = ["pl-2", "pl-6", "pl-10", "pl-14", "pl-18", "pl-22", "pl-26", "pl-30"];

/** "Move to…": the folder tree as a list of buttons. Choosing one moves the items there. A folder that is being moved, or lies inside what is, cannot be chosen. */
export function MoveDialog({ label, folders, folderIds, from, run, onClose }: { label: string; folders: FolderData[]; folderIds: string[]; from: string | null; run: (to: string | null) => Promise<Change>; onClose: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function choose(to: string | null) {
    setBusy(true);
    const done = await run(to);
    setBusy(false);
    if (done.ok) onClose();
    else setSaid(refusedWords(done, "Nothing was moved. Please try again."));
  }
  const rows = treeOrder(folders);
  return (
    <Frame title={`Move ${label}`} description={`Choose where it goes. Folders go at most ${DEPTH_MAX} levels deep.`} onClose={onClose}>
      <div role="group" aria-label="Folders" className="grid max-h-[50vh] gap-1 overflow-y-auto">
        <Button variant="ghost" disabled={busy} className={cn("justify-start max-md:h-10", from === null && "bg-muted")} onClick={() => void choose(null)}>
          <HomeIcon />Home (the top level){from === null && <span className="ml-auto text-xs text-muted-foreground">now here</span>}
        </Button>
        {rows.map(({ folder, depth }) => {
          const blocked = folderIds.some((id) => isWithin(folders, folder.id, id));
          return (
            <Button key={folder.id} variant="ghost" disabled={busy || blocked} className={cn("justify-start max-md:h-10", INDENT[depth], from === folder.id && "bg-muted")} onClick={() => void choose(folder.id)}>
              <FolderIcon /><span className="truncate">{folder.name}</span>{from === folder.id && <span className="ml-auto shrink-0 text-xs text-muted-foreground">now here</span>}
            </Button>
          );
        })}
      </div>
      <Said words={said} />
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
      </AlertDialogFooter>
    </Frame>
  );
}
