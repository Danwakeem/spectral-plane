// Invite someone to a space (T-0220, FDN-091, FDN-095). The link is a bearer secret that gives membership. It is in the answer of one request, held here in this component's
// own state (never in router data, the address, history, storage or a cookie), shown with Copy, and gone when the dialog closes: the dialog is mounted only while it is open,
// so closing it unmounts the state. The screen behind it reads the live invites again and never gets the link.
import { useState } from "react";
import { LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { makeSpaceInvite, type SpaceData } from "@/lib/api";

type Role = SpaceData["role"];

/** What each role may do, in one plain line. */
export const ROLE_LINES: Record<Role, { label: string; line: string }> = {
  viewer: { label: "Viewer", line: "Sees the space's pages and comments on them." },
  contributor: { label: "Contributor", line: "Does what a Viewer does, and also edits pages." },
  admin: { label: "Admin", line: "Does everything, and invites and removes people." },
};
const ROLES: Role[] = ["viewer", "contributor", "admin"];
const FAILED = "No link was made. Please try again.";
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });

export function SpaceInviteDialog({ space, csrf, onMade, onClose }: { space: string; csrf: string; /** Called once a link exists, so the live invites are read again. It is given no link. */ onMade: () => void; onClose: () => void }) {
  const [role, setRole] = useState<Role>("viewer");
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<{ link: string; role: Role; expiresAt: string } | null>(null);
  const [copy, setCopy] = useState<"copied" | "by-hand" | null>(null);

  const make = async () => {
    if (making) return;
    setMaking(true);
    setProblem(null);
    try {
      const done = await makeSpaceInvite(csrf, space, role);
      if (done.ok) {
        setMade({ link: done.link, role: done.role, expiresAt: done.expiresAt });
        onMade();
      } else setProblem(done.message ?? FAILED);
    } catch {
      setProblem(FAILED);
    } finally {
      setMaking(false);
    }
  };
  const copyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("copied");
    } catch {
      setCopy("by-hand");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* With a link on the screen, only the Done button or Escape closes: a stray click outside must not drop the one chance to copy it. */}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" onInteractOutside={(event) => made !== null && event.preventDefault()}>
        {made === null ? (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle>Invite someone</DialogTitle>
              <DialogDescription>Choose what the person may do. They sign in with their own account and accept the link.</DialogDescription>
            </DialogHeader>
            <fieldset className="space-y-2">
              <legend className="sr-only">What the person may do</legend>
              {ROLES.map((r) => (
                <Label key={r} className="items-start gap-2 font-normal">
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-0.5 size-4 accent-primary" />
                  <span>
                    <span className="font-medium">{ROLE_LINES[r].label}</span>
                    <span className="block text-sm text-muted-foreground">{ROLE_LINES[r].line}</span>
                  </span>
                </Label>
              ))}
            </fieldset>
            {problem !== null && (
              <p role="alert" data-invite-problem="" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" className="max-md:h-10" onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" disabled={making} className="max-md:h-10" onClick={() => void make()}>
                <LinkIcon />
                Make a link
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div data-new-invite="" className="space-y-4">
            <DialogHeader>
              <DialogTitle>Your invite link</DialogTitle>
              <DialogDescription>This link makes one person a {ROLE_LINES[made.role].label}. Copy it now: it is shown this once and cannot be shown again.</DialogDescription>
            </DialogHeader>
            <div className="flex gap-2">
              <Input readOnly aria-label="Invite link" value={made.link} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 font-mono text-xs max-md:h-10" />
              <Button type="button" size="sm" className="max-md:h-10" onClick={() => void copyLink(made.link)}>
                {copy === "copied" ? "Copied" : "Copy"}
              </Button>
            </div>
            {copy === "by-hand" && (
              <p role="status" className="text-sm text-muted-foreground">
                Your browser did not let this page copy. Select the link and copy it by hand.
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              It works once, for 7 days (until {dayOf(made.expiresAt)}). Send it only to the person you mean: whoever opens it first, signed in, can accept it. You can revoke it from the live invites.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" className="max-md:h-10" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
