// T-0135: the confirmation for a bulk Make public or Archive. It says how many pages and lists their titles (scrolling when many); the words
// match the one-page dialogs (visibility.tsx and the archive dialog on the Pages screen). Fixed words only, never the server's text.
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { PageData } from "@/lib/api";

export type BulkKind = "public" | "archive";
/** Everything the bar can do to the ticked pages. */
export type BulkAction = BulkKind | "private" | "restore" | "pin" | "unpin";

const plural = (n: number) => (n === 1 ? "1 page" : `${n} pages`);

/** Asks before the change. `pages` are the ones that would change, or null while closed. */
export function BulkDialog({ kind, pages, onClose, onConfirm }: { kind: BulkKind; pages: PageData[] | null; onClose: () => void; onConfirm: () => void }) {
  const isPublic = kind === "public";
  return (
    <AlertDialog open={pages !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isPublic ? `Make ${plural(pages?.length ?? 0)} public?` : `Archive ${plural(pages?.length ?? 0)}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {isPublic ? "Anyone with their links will see them." : "They stop being visible at their links right away. Nothing is deleted: you can restore them from the Archived tab."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul aria-label="Pages to change" className="max-h-48 list-disc space-y-1 overflow-y-auto rounded-md border px-6 py-2 text-sm">
          {(pages ?? []).map((p) => (
            <li key={p.id} className="break-words">“{p.title}”</li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={isPublic ? "default" : "destructive"} onClick={onConfirm}>
            {isPublic ? "Make public" : "Archive"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
