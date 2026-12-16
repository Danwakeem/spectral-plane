// Who can see a page (R-0020 §8.4): the badge, and the dialog that asks before the switch. The words are fixed here, never from a request.
import { useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
/** What the menu item of a public page says about visitors changing its data: asks first to allow it, and stops at once. */
export const visitorsLabel = (page: PageData) => (page.visitorsCanChange ? "Stop visitors changing data" : "Let visitors change data…");

const TO_PUBLIC = "Anyone with the link will see it.";
const TO_RESTRICTED = "Its link stops working. Previews already posted in chats are not recalled. If the page uses saved state, it stops showing it here.";
const VISITORS_LABEL = "Anyone with the link can change its data";
const VISITORS_WARNING = "They can change what the page saves, such as ticks and votes, but not how it looks.";

/** The unticked box, with its sentence. Its state lives where it is drawn, so a dialog that closes forgets it. */
function VisitorsChoice({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 text-left">
      <Checkbox id="visitors-can-change" checked={checked} onCheckedChange={(next) => onChange(next === true)} className="mt-0.5" />
      <div className="grid gap-1">
        <Label htmlFor="visitors-can-change">{VISITORS_LABEL}</Label>
        <p className="text-sm text-muted-foreground">{VISITORS_WARNING}</p>
      </div>
    </div>
  );
}

/** The dialog's inside: mounted only while the dialog is open, so its tick starts unticked every time. */
function SwitchBody({ page, onConfirm }: { page: PageData; onConfirm: (page: PageData, to: "public" | "restricted", visitorsCanChange: boolean) => void }) {
  const toPublic = page.visibility === "restricted";
  const [visitors, setVisitors] = useState(false);
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{toPublic ? "Make this page public?" : "Make this page private?"}</AlertDialogTitle>
        <AlertDialogDescription>
          “{page.title}”. {toPublic ? TO_PUBLIC : TO_RESTRICTED}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {toPublic && <VisitorsChoice checked={visitors} onChange={setVisitors} />}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={() => onConfirm(page, toPublic ? "public" : "restricted", toPublic && visitors)}>{toPublic ? "Make public" : "Make private"}</AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/**
 * Asks before the switch. `page` is the page being switched, or null while closed; `onConfirm` sends the change to the other state, and, for a switch to public, whether
 * the person ticked "Anyone with the link can change its data". It is false (and not sent) for a switch to private.
 */
export function VisibilityDialog({ page, onClose, onConfirm }: { page: PageData | null; onClose: () => void; onConfirm: (page: PageData, to: "public" | "restricted", visitorsCanChange: boolean) => void }) {
  return (
    <AlertDialog open={page !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>{page && <SwitchBody page={page} onConfirm={onConfirm} />}</AlertDialogContent>
    </AlertDialog>
  );
}

/** Asks before visitors with the link may change a public page's data: the same words as the box in "Make public…". `page` is null while closed. */
export function VisitorsDialog({ page, onClose, onConfirm }: { page: PageData | null; onClose: () => void; onConfirm: (page: PageData) => void }) {
  return (
    <AlertDialog open={page !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Let visitors change its data?</AlertDialogTitle>
          <AlertDialogDescription>
            “{page?.title}”. {VISITORS_LABEL}. {VISITORS_WARNING}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => page && onConfirm(page)}>Let visitors change data</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
