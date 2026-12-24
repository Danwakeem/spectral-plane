// The screen to manage one shared space (T-0220, T-0221, FDN-091): `/spaces/<id>`. An Admin invites people (the link is shown once, in a dialog), sees the live invites and the
// members, changes a member's role, removes a member, renames the space, sets whether public pages are allowed, deletes the space when it has no pages, and may leave. Any other member sees only "Leave space". Personal has no such screen.
// Everything shown is what the routes answer: a refusal is the server's word, and hiding a button is never the protection. Names are people's own text, drawn as text only.
// After a change the router reads the screen again; a link is never in the loader's data.
import { useState } from "react";
import { ArrowLeftIcon, LogOutIcon, PencilIcon, Trash2Icon, UserMinusIcon, UserPlusIcon } from "lucide-react";
import { Link, useLoaderData, useNavigate, useRevalidator, useRouteLoaderData, type LoaderFunctionArgs } from "react-router";
import { DomainCard } from "@/components/domain-card";
import { Frame, NameDialog, Said } from "@/components/folder-dialogs";
import { ROLE_LINES, SpaceInviteDialog } from "@/components/space-invite-dialog";
import { AlertDialogCancel, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { deleteSpace, getDomain, heldWords, getSpaceAccess, getSpaces, leaveSpace, removeSpaceMember, renameSpace, revokeSpaceInvite, setSpaceMemberRole, setSpacePublicPages, type Change, type DomainLoad, type SessionData, type SpaceAccessData, type SpaceData } from "@/lib/api";
import { pagesAddress } from "@/lib/spaces";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

interface Data {
  /** The space, or null: it is not among the person's (or does not exist; the server says the same for both). */
  space: SpaceData | null;
  /** Only for an Admin; null for every other role (the server would refuse), and when the Admin's list could not be read. */
  access: SpaceAccessData | null;
  /** Only for an Admin, as `access` (T-0260). */
  domain: DomainLoad | null;
}

export async function loader({ params }: LoaderFunctionArgs): Promise<Data> {
  const id = params.spaceId ?? "";
  const space = (await getSpaces()).find((s) => s.id === id) ?? null;
  if (space?.role !== "admin") return { space, access: null, domain: null };
  const [access, domain] = await Promise.all([getSpaceAccess(space.id), getDomain(space.id)]);
  return { space, access, domain };
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });
const FAILED = "Nothing was changed. Please try again.";
const said = (done: Change, what = "manage this space") => (done.ok ? null : done.code === "held" ? heldWords("Nothing was changed", what) : (done.message ?? FAILED));

type Dialog = { kind: "invite" } | { kind: "rename" } | { kind: "delete" } | { kind: "remove"; handle: string; name: string | null } | { kind: "leave" } | { kind: "public-off" };

export function Component() {
  const { space, access, domain } = useLoaderData() as Data;
  if (space === null) return <Missing />;
  // Another space's screen starts fresh: nothing said or opened before follows the person from one space to another.
  return <Screen key={space.id} space={space} access={access} domain={domain} />;
}

function Missing() {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="font-medium">That space is not among yours</p>
        <p className="max-w-sm text-sm text-muted-foreground">It does not exist, or you are not in it.</p>
        <Button asChild size="sm" className="max-md:h-10">
          <Link to="/pages">Back to Personal</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function Screen({ space, access, domain }: { space: SpaceData; access: SpaceAccessData | null; domain: DomainLoad | null }) {
  const session = useRouteLoaderData("root") as SessionData;
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const admin = space.role === "admin";
  const reload = () => void revalidator.revalidate();
  // The Admin may lower themself only while another Admin remains; the server decides again (it counts only live Admins) and says so in words.
  const otherAdmins = access?.members.some((m) => !m.you && m.role === "admin") ?? false;

  /** One change: its words (the server's, when it refused) go on the screen; a success reads the screen again. */
  async function change(run: () => Promise<Change>, success: string) {
    setBusy(true);
    setNote(null);
    try {
      const done = await run();
      if (done.ok) {
        setNote({ ok: true, text: success });
        reload();
      } else setNote({ ok: false, text: said(done) ?? FAILED });
    } catch {
      setNote({ ok: false, text: FAILED });
    } finally {
      setBusy(false);
    }
  }
  const setPublic = async (on: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await setSpacePublicPages(session.csrf, space.id, on);
      if (done.ok) {
        setNote({ ok: true, text: on ? "Public pages are allowed in this space." : done.madePrivate === 0 ? "Public pages are not allowed now. No page was public." : `Public pages are not allowed now. ${done.madePrivate === 1 ? "1 page was" : `${done.madePrivate} pages were`} made private.` });
        reload();
      } else setNote({ ok: false, text: done.message ?? FAILED });
    } catch {
      setNote({ ok: false, text: FAILED });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="sky relative">
        <Link to={pagesAddress(space.id)} className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline max-md:min-h-10 max-md:items-center">
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Pages in this space
        </Link>
        <h1 data-space-name="" className="mt-1 font-heading text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">
          {space.name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{admin ? "Manage who is in this space." : `You are a ${ROLE_LINES[space.role].label} of this space.`}</p>
        {admin && (
          <Button type="button" variant="outline" size="sm" className="mt-3 max-md:h-10" onClick={() => setDialog({ kind: "rename" })}>
            <PencilIcon />
            Rename space…
          </Button>
        )}
      </div>

      {note !== null && (
        <p role={note.ok ? "status" : "alert"} data-space-note="" className={cn("rounded-md border px-3 py-2 text-sm [overflow-wrap:anywhere]", note.ok ? "text-foreground" : "border-destructive text-destructive")}>
          {note.text}
        </p>
      )}

      {admin && access === null && (
        <p role="alert" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">
          The people of this space could not be loaded just now. Please try again in a moment.
        </p>
      )}

      {admin && access !== null && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Invite someone</CardTitle>
              <CardDescription>A link makes one person a member. It works once, for 7 days. At most {access.max.members} people and {access.max.invites} live links.</CardDescription>
              <div className="pt-2">
                <Button type="button" className="max-md:h-10" onClick={() => setDialog({ kind: "invite" })}>
                  <UserPlusIcon />
                  Invite someone
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Separator />
              <h2 className="px-6 pt-4 text-sm font-medium">Live invites</h2>
              {access.invites.length === 0 ? (
                <p className="px-6 pb-6 pt-2 text-sm text-muted-foreground">No link is waiting to be used.</p>
              ) : (
                <ul className="divide-y pt-2">
                  {access.invites.map((invite) => (
                    <li key={invite.inviteId} data-invite="" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3 text-sm">
                      <Badge variant="outline">{ROLE_LINES[invite.role].label}</Badge>
                      <span className="min-w-0 flex-1 basis-40 text-muted-foreground">
                        made {when(invite.createdAt)}, ends {dayOf(invite.expiresAt)}
                      </span>
                      <Button type="button" variant="outline" size="sm" disabled={busy} className="max-md:h-10" onClick={() => void change(() => revokeSpaceInvite(session.csrf, space.id, invite.inviteId), "The link was revoked. It can no longer be used.")}>
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Members</CardTitle>
              <CardDescription>Everyone who can open this space’s pages.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Separator />
              <ul className="divide-y">
                {access.members.map((member) => (
                  <li key={member.handle} data-member="" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3 text-sm">
                    <div className="min-w-0 flex-1 basis-40">
                      <span className="font-medium [overflow-wrap:anywhere]">{member.name ?? "No name"}</span>
                      {member.you && (
                        <Badge variant="secondary" className="ml-2">
                          You
                        </Badge>
                      )}
                      <span className="block text-xs text-muted-foreground">since {when(member.since)}</span>
                    </div>
                    {!member.you || otherAdmins ? (
                      <select
                        aria-label={`Role of ${member.you ? "you" : (member.name ?? "this member")}`}
                        data-member-role=""
                        value={member.role}
                        disabled={busy}
                        onChange={(event) => void change(() => setSpaceMemberRole(session.csrf, space.id, member.handle, event.target.value as SpaceData["role"]), "The role was changed.")}
                        className="h-8 rounded-md border bg-background px-2 text-sm disabled:opacity-50 max-md:h-10"
                      >
                        {(["viewer", "contributor", "admin"] as const).map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LINES[role].label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge variant="outline">{ROLE_LINES[member.role].label}</Badge>
                    )}
                    {!member.you && (
                      <Button type="button" variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive max-md:h-10" aria-label={`Remove ${member.name ?? "this member"}`} onClick={() => setDialog({ kind: "remove", handle: member.handle, name: member.name })}>
                        <UserMinusIcon />
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Public pages</CardTitle>
              <CardDescription>Allow pages of this space to be made public, so anyone with a page’s link can open it. When this is off, every page here is private.</CardDescription>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  role="switch"
                  id="public-pages"
                  aria-checked={access.publicPages}
                  disabled={busy}
                  onClick={() => (access.publicPages ? setDialog({ kind: "public-off" }) : void setPublic(true))}
                  className={cn("relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 max-md:h-7 max-md:w-12", access.publicPages ? "bg-primary" : "bg-muted")}
                >
                  <span aria-hidden="true" className={cn("absolute top-0.5 left-0 size-4.5 rounded-full bg-background shadow transition-transform max-md:size-5.5", access.publicPages ? "translate-x-5.5" : "translate-x-0.5")} />
                </button>
                <label htmlFor="public-pages" className="text-sm">
                  {access.publicPages ? "Public pages are allowed" : "Public pages are not allowed"}
                </label>
              </div>
            </CardHeader>
          </Card>
        </>
      )}

      {admin && domain !== null && <DomainCard key={space.id} load={domain} space={space.id} csrf={session.csrf} />}

      <Card>
        <CardHeader>
          <CardTitle>Leave space</CardTitle>
          <CardDescription>{admin ? "You lose this space’s pages at once, and invite links you made stop working. Someone must invite you again to come back." : "You lose this space’s pages at once. Someone must invite you again to come back."}</CardDescription>
          <div className="pt-2">
            <Button type="button" variant="outline" className="text-destructive hover:text-destructive max-md:h-10" onClick={() => setDialog({ kind: "leave" })}>
              <LogOutIcon />
              Leave space…
            </Button>
          </div>
        </CardHeader>
      </Card>

      {admin && (
        <Card>
          <CardHeader>
            <CardTitle>Delete space</CardTitle>
            <CardDescription>Only a space with no pages can be deleted: move or delete its pages first, archived ones too. Deleting removes the space, its members, its invite links and its folders for good.</CardDescription>
            <div className="pt-2">
              <Button type="button" variant="outline" className="text-destructive hover:text-destructive max-md:h-10" onClick={() => setDialog({ kind: "delete" })}>
                <Trash2Icon />
                Delete space…
              </Button>
            </div>
          </CardHeader>
        </Card>
      )}

      {dialog?.kind === "rename" && (
        <NameDialog
          title="Rename this space"
          description="Everyone in the space sees the new name. Its pages and members stay as they are."
          initial={space.name}
          action="Rename"
          label="Space name"
          run={async (name) => {
            const done = await renameSpace(session.csrf, space.id, name);
            if (done.ok) {
              setNote({ ok: true, text: "The space was renamed." });
              reload();
            }
            return done;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "delete" && (
        <Ask
          title={`Delete “${space.name}”?`}
          description="The space, its members, its invite links and its folders are deleted for good, and its address stops working. This only works while the space has no pages: if any remain, move or delete them first."
          action="Delete space"
          run={() => deleteSpace(session.csrf, space.id)}
          onDone={() => void navigate("/pages")}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "invite" && <SpaceInviteDialog space={space.id} csrf={session.csrf} onMade={reload} onClose={() => setDialog(null)} />}
      {dialog?.kind === "remove" && (
        <Ask
          title={`Remove ${dialog.name ?? "this member"}?`}
          description={`They lose this space’s pages at once, and the invite links they made stop working. They can come back only if an Admin invites them again.`}
          action="Remove"
          run={() => removeSpaceMember(session.csrf, space.id, dialog.handle)}
          onDone={() => {
            setDialog(null);
            setNote({ ok: true, text: "The member was removed." });
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "leave" && (
        <Ask
          title={`Leave “${space.name}”?`}
          description={admin ? "You lose this space’s pages at once, and invite links you made stop working. You can come back only if an Admin invites you again." : "You lose this space’s pages at once. You can come back only if an Admin invites you again."}
          action="Leave space"
          run={() => leaveSpace(session.csrf, space.id)}
          onDone={() => void navigate("/pages")}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "public-off" && (
        <Frame title="Stop allowing public pages?" description="Every public page of this space becomes private, and visitors can no longer change anything on them. Nobody can make a page public here until you allow it again." onClose={() => setDialog(null)}>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                setDialog(null);
                void setPublic(false);
              }}
            >
              Make them private
            </Button>
          </AlertDialogFooter>
        </Frame>
      )}
    </div>
  );
}

/** A question before a change that cannot be undone here. The server's refusal (the last Admin) is shown in its own words and the dialog stays open. */
function Ask({ title, description, action, run, onDone, onClose }: { title: string; description: string; action: string; run: () => Promise<Change>; onDone: () => void; onClose: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setProblem(null);
    try {
      const done = await run();
      if (done.ok) onDone();
      else setProblem(said(done));
    } catch {
      setProblem(FAILED);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Frame title={title} description={description} onClose={onClose}>
      <Said words={problem} />
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button variant="destructive" disabled={busy} onClick={() => void go()}>
          {action}
        </Button>
      </AlertDialogFooter>
    </Frame>
  );
}
