import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** One row of a list inside a card: a mark, a title (text only), a line of facts, and an action. */
export function ListRow({ icon, title, badge, meta, action }: { icon: ReactNode; title: string; badge?: ReactNode; meta: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50 text-muted-foreground" aria-hidden="true">{icon}</div>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{title}</span>
          {badge}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">{meta}</div>
      </div>
      {action}
    </li>
  );
}

/**
 * A button that asks first. `what` is a stranger's or the person's own text: it is drawn as text. The change is made by `onConfirm`,
 * which the screen sends through the router.
 */
export function ConfirmButton({
  label,
  icon,
  title,
  description,
  confirm,
  disabled,
  onConfirm,
}: {
  label: string;
  icon: ReactNode;
  title: string;
  description: string;
  confirm: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} className="text-destructive hover:text-destructive max-md:h-10">
          {icon}
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>{confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface Outcome {
  ok: boolean;
  message: string;
}

/** What a screen says after a change: fixed words chosen by the screen (or the core's own words), never the request's text. */
export function Said({ outcome }: { outcome: Outcome | undefined }) {
  if (!outcome) return null;
  return (
    <p role={outcome.ok ? "status" : "alert"} className={`rounded-md border px-4 py-2.5 text-sm [overflow-wrap:anywhere] ${outcome.ok ? "bg-muted/50" : "border-destructive text-destructive"}`}>
      {outcome.message}
    </p>
  );
}
