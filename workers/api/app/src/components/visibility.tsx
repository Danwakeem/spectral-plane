// Who can see a page (R-0020 §8.4): the badge, and the dialog that asks before the switch. The words are fixed here, never from a request.
import { GlobeIcon, LockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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

/** "Private" for a restricted page, "Public" for one that serves at its link. */
export function VisibilityBadge({ page }: { page: PageData }) {
  return page.visibility === "restricted" ? (
    <Badge variant="outline" className="gap-1" data-visibility="restricted">
      <LockIcon className="size-3" aria-hidden="true" />
      Private
    </Badge>
  ) : (
    <Badge variant="secondary" className="gap-1" data-visibility="public">
      <GlobeIcon className="size-3" aria-hidden="true" />
      Public
    </Badge>
  );
}

/** What the menu item says: the switch to the other state. */
export const switchLabel = (page: PageData) => (page.visibility === "restricted" ? "Make public…" : "Make private…");

const TO_PUBLIC = "Anyone with the link will see it. Anyone you let edit it changes what they see.";
const TO_RESTRICTED = "Its link stops working. Previews already posted in chats are not recalled. If the page uses saved state, it stops showing it here.";

/** Asks before the switch. `page` is the page being switched, or null while closed; `onConfirm` sends the change to the other state. */
export function VisibilityDialog({ page, onClose, onConfirm }: { page: PageData | null; onClose: () => void; onConfirm: (page: PageData, to: "public" | "restricted") => void }) {
  const toPublic = page?.visibility === "restricted";
  return (
    <AlertDialog open={page !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{toPublic ? "Make this page public?" : "Make this page private?"}</AlertDialogTitle>
          <AlertDialogDescription>
            “{page?.title}”. {toPublic ? TO_PUBLIC : TO_RESTRICTED}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => page && onConfirm(page, toPublic ? "public" : "restricted")}>{toPublic ? "Make public" : "Make private"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
