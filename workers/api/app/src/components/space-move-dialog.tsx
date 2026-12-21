// "Move to a space…" (T-0214, FDN-091): the places the person may move pages to, and what a move does. One request of at most 50 pages at a time is the screen's business
// (`run`); this dialog only asks where, and shows what the server refused, in the server's words, for the pages it refused. Names are people's own text, drawn as text.
import { useState } from "react";
import { HomeIcon, UsersIcon } from "lucide-react";
import { AlertDialogCancel, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Frame } from "@/components/folder-dialogs";
import type { PageData } from "@/lib/api";
import type { MoveTarget } from "@/lib/spaces";

const ROLE = { viewer: "Viewer", contributor: "Contributor", admin: "Admin" } as const;

/** What was not moved: the page's title and the server's words about it. */
export interface NotMoved {
  title: string;
  message: string;
}

export function SpaceMoveDialog({ pages, targets, run, onClose }: { pages: PageData[]; targets: MoveTarget[]; run: (to: string | null) => Promise<NotMoved[]>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<NotMoved[] | null>(null);
  const [first] = pages;
  const several = pages.length > 1;
  const anyPublic = pages.some((p) => p.visibility === "public");
  async function choose(to: string | null) {
    setBusy(true);
    const left = await run(to);
    setBusy(false);
    if (left.length === 0) onClose();
    else setRefused(left);
  }
  const it = several ? "Each page" : "The page";
  return (
    <Frame
      title={several ? `Move ${pages.length} pages to a space` : `Move “${first?.title ?? ""}” to a space`}
      description={
        <>
          {it} keeps its link and the people it is shared with. {several ? "They leave their" : "It leaves its"} folder, and invite links not yet accepted stop working.
          {anyPublic && " A public page becomes private if the space does not allow public pages."}
        </>
      }
      onClose={onClose}
    >
      {refused === null ? (
        <div role="group" aria-label="Places" className="grid max-h-[50vh] grid-cols-[minmax(0,1fr)] gap-1 overflow-y-auto">
          {targets.map((t) => (
            <Button key={t.id ?? "personal"} variant="ghost" disabled={busy} className="w-full justify-start max-md:h-10" onClick={() => void choose(t.id)}>
              {t.id === null ? <HomeIcon /> : <UsersIcon />}
              <span className="min-w-0 flex-1 truncate text-left">{t.name}</span>
              {t.role !== null && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ROLE[t.role]}</span>}
            </Button>
          ))}
        </div>
      ) : (
        <div role="alert" className="grid max-h-[40vh] gap-1.5 overflow-y-auto text-sm text-destructive [overflow-wrap:anywhere]">
          <p>{refused.length === 1 && !several ? "Nothing was moved." : `${refused.length === 1 ? "1 page was" : `${refused.length} pages were`} not moved:`}</p>
          {refused.map((r, n) => (
            <p key={n}>{several ? `“${r.title}”: ${r.message}` : r.message}</p>
          ))}
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>{refused === null ? "Cancel" : "Close"}</AlertDialogCancel>
      </AlertDialogFooter>
    </Frame>
  );
}
