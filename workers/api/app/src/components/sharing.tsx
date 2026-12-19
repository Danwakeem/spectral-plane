// Sharing a private page with a person (T-0168, R-0024 I2): who has access, a link made in place (T-0181; shown once, in this dialog only), and the live links.
// Every name here is a person's own text, drawn as text.
// A new invite link is a bearer secret (T-0181, FDN-087). It is in the answer of one request, held here in this component's own state (never in router data,
// the address, history, storage or a cookie), shown with Copy, and gone when the dialog closes or the person presses Done. The page's frame never sees it.
import { useState } from "react";
import { useFetcher, useRevalidator } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { makeInvite, type AccessData, type PageData } from "@/lib/api";
import { when } from "@/lib/when";

/** A date, for an end that is ahead of now (`when` words only the past). */
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });

/** The same sentence as `INVITE_PUBLIC_SENTENCE` in the core, which refuses an invite to a public page (T-0175). */
const PUBLIC_SENTENCE = "This page is public: anyone with the link can already open it. Make it private to invite people.";

const ROLE_WORDS = { view: "Can view", edit: "Can edit" } as const;

/** The dialog. `access` is null while closed; the page's loader reads it only for an address that asks for it. */
/** The link just made, with the role it gives. Held only in the dialog's component state. */
interface MadeLink {
  link: string;
  role: "view" | "edit";
}

export function SharingDialog({ page, access, csrf, onClose }: { page: PageData; access: AccessData | null; csrf: string; onClose: () => void }) {
  const fetcher = useFetcher<{ ok: boolean; message: string }>();
  const revalidator = useRevalidator();
  const [made, setMade] = useState<MadeLink | null>(null);
  const [role, setRole] = useState<"view" | "edit">("view");
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copy, setCopy] = useState<"copied" | "by-hand" | null>(null);
  // A dialog that is not open holds no link, however it was closed (a button, Escape, the browser's Back): reset during render, not in an effect.
  if (access === null && (made !== null || problem !== null || copy !== null)) {
    setMade(null);
    setProblem(null);
    setCopy(null);
  }
  const close = () => {
    setMade(null);
    setProblem(null);
    setCopy(null);
    onClose();
  };
  const busy = fetcher.state !== "idle";
  const make = async () => {
    setMaking(true);
    setProblem(null);
    setCopy(null);
    setMade(null);
    try {
      const done = await makeInvite(csrf, page.id, role);
      if (done.ok) {
        setMade({ link: done.link, role: done.role });
        // The live-invites list is read again; the loader's data never holds the link.
        void revalidator.revalidate();
      } else setProblem(done.message);
    } catch {
      setProblem("No link was made. Please try again.");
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
  const send = (fields: Record<string, string>) => void fetcher.submit({ ...fields, csrf, artifactId: page.id }, { method: "post" });
  return (
    <Dialog open={access !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share this page</DialogTitle>
          <DialogDescription>“{page.title}”. A person you invite signs in with their own account. A link works once, for 7 days.</DialogDescription>
        </DialogHeader>
        {access !== null && (
          <div className="space-y-6">
            {fetcher.data && !fetcher.data.ok && (
              <p role="alert" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">
                {fetcher.data.message}
              </p>
            )}
            <section aria-label="People with access" className="space-y-2">
              <h3 className="text-sm font-medium">People with access</h3>
              {access.people.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody else has access yet.</p>
              ) : (
                <ul className="space-y-2">
                  {access.people.map((person) => (
                    <li key={person.handle} data-person="" className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 break-words">{person.name ?? "A person with no name"}</span>
                      <Badge variant="outline">{ROLE_WORDS[person.role]}</Badge>
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => send({ intent: "remove-person", person: person.handle })}>
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-label="Invite with a link" className="space-y-2">
              <h3 className="text-sm font-medium">Invite with a link</h3>
              {page.visibility === "public" ? (
                <p data-public-invites="" className="text-sm text-muted-foreground">
                  {PUBLIC_SENTENCE}
                </p>
              ) : (
                <div className="space-y-3">
                  <fieldset className="space-y-1">
                    <legend className="sr-only">What the link allows</legend>
                    <Label className="gap-2 font-normal">
                      <input type="radio" name="role" value="view" checked={role === "view"} onChange={() => setRole("view")} className="size-4 accent-primary" />
                      Can view and comment
                    </Label>
                    <Label className="gap-2 font-normal">
                      <input type="radio" name="role" value="edit" checked={role === "edit"} onChange={() => setRole("edit")} className="size-4 accent-primary" />
                      Can edit
                    </Label>
                  </fieldset>
                  <Button type="button" size="sm" disabled={making} onClick={() => void make()}>
                    Make a link
                  </Button>
                  {problem !== null && (
                    <p role="alert" data-invite-problem="" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">
                      {problem}
                    </p>
                  )}
                  {made !== null && (
                    <div data-new-invite="" className="space-y-2 rounded-md border px-3 py-3">
                      <p className="text-sm font-medium">Your invite link</p>
                      <p className="text-sm text-muted-foreground">
                        This link lets one person {made.role === "edit" ? "view and change" : "view"} the page. Copy it now: it is shown this once and cannot be shown again.
                      </p>
                      <div className="flex gap-2">
                        <Input readOnly aria-label="Invite link" value={made.link} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 font-mono text-xs" />
                        <Button type="button" size="sm" onClick={() => void copyLink(made.link)}>
                          {copy === "copied" ? "Copied" : "Copy"}
                        </Button>
                      </div>
                      {copy === "by-hand" && (
                        <p role="status" className="text-sm text-muted-foreground">
                          Your browser did not let this page copy. Select the link above and copy it by hand.
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        It works once, for 7 days. Send it only to the person you mean: whoever opens it first, signed in, can accept it. You can revoke it from Live invites below.
                      </p>
                      <Button type="button" variant="outline" size="sm" onClick={() => { setMade(null); setCopy(null); }}>
                        Done
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>
            <section aria-label="Live invites" className="space-y-2">
              <h3 className="text-sm font-medium">Live invites</h3>
              {access.invites.length === 0 ? (
                <p className="text-sm text-muted-foreground">No link is waiting to be used.</p>
              ) : (
                <ul className="space-y-2">
                  {access.invites.map((invite) => (
                    <li key={invite.inviteId} data-invite="" className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant="outline">{ROLE_WORDS[invite.role]}</Badge>
                      <span className="min-w-0 flex-1 text-muted-foreground">made {when(invite.createdAt)}, ends {dayOf(invite.expiresAt)}</span>
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => send({ intent: "revoke-invite", inviteId: invite.inviteId })}>
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
