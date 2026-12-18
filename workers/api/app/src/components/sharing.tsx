// Sharing a private page with a person (T-0168, R-0024 I2): who has access, a plain form that makes a link (shown once by the server), and the live links.
// Every name here is a person's own text, drawn as text. The link is never in this app's data: the form posts to the server-rendered page that shows it once.
import { useFetcher } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { AccessData, PageData } from "@/lib/api";
import { when } from "@/lib/when";

/** A date, for an end that is ahead of now (`when` words only the past). */
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });

/** The same sentence as `INVITE_PUBLIC_SENTENCE` in the core, which refuses an invite to a public page (T-0175). */
const PUBLIC_SENTENCE = "This page is public: anyone with the link can already open it. Make it private to invite people.";

const ROLE_WORDS = { view: "Can view", edit: "Can edit" } as const;

/** The dialog. `access` is null while closed; the page's loader reads it only for an address that asks for it. */
export function SharingDialog({ page, access, csrf, onClose }: { page: PageData; access: AccessData | null; csrf: string; onClose: () => void }) {
  const fetcher = useFetcher<{ ok: boolean; message: string }>();
  const busy = fetcher.state !== "idle";
  const send = (fields: Record<string, string>) => void fetcher.submit({ ...fields, csrf, artifactId: page.id }, { method: "post" });
  return (
    <Dialog open={access !== null} onOpenChange={(open) => !open && onClose()}>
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
                <>
                  {/* A plain form post, not a request of this app: the answer is a page of the server that shows the link this once. */}
                  <form method="post" action={`/pages/${page.id}/invite`} className="space-y-3">
                    <input type="hidden" name="csrf" value={csrf} />
                    <fieldset className="space-y-1">
                      <legend className="sr-only">What the link allows</legend>
                      <Label className="gap-2 font-normal">
                        <input type="radio" name="role" value="view" defaultChecked className="size-4 accent-primary" />
                        Can view and comment
                      </Label>
                      <Label className="gap-2 font-normal">
                        <input type="radio" name="role" value="edit" className="size-4 accent-primary" />
                        Can edit
                      </Label>
                    </fieldset>
                    <Button type="submit" size="sm">
                      Make a link
                    </Button>
                  </form>
                </>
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
