// The commenting view of one page (R-0019 §6, T-0119 read, T-0121 write). The page is drawn in a frame whose address the Worker serves
// (`/_frame/pages/<id>?v=<n>`): the frame's own header makes it a sandbox, and the app's policy lets it frame nothing else. Everything
// that comes from the page or from a note (titles, snapshots, quotes, notes, names) is drawn here as text, and no node of the stored
// page is ever put into this document.
import { useState, useSyncExternalStore } from "react";
import { ArchiveRestoreIcon, ArrowLeftIcon, BotIcon, ClipboardCopyIcon, ExternalLinkIcon, GlobeIcon, LockIcon, MessageSquarePlusIcon, RefreshCwIcon, UsersIcon } from "lucide-react";
import { Link, useFetcher, useLoaderData, useRevalidator, useRouteLoaderData, useSearchParams, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { addComment, getAccess, getComments, getPage, getPreview, removePerson, restorePage, revokeInvite, setCommentResolved, setVisibility, type AccessData, type Change, type CommentData, type PageData, type SessionData, type ThreadData } from "@/lib/api";
import { SharingDialog } from "@/components/sharing";
import { switchLabel, VisibilityBadge, VisibilityDialog } from "@/components/visibility";
import { createCommentStore, type CommentStore, type ViewState } from "@/lib/comment-view";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

interface Data {
  page: PageData;
  store: CommentStore;
  /** Who has access, read only while the address asks for the Sharing dialog (`?sharing=1`) and the person owns the page. */
  access: AccessData | null;
}

// One store for the page being viewed: the same one while the loader runs again (after Restore, Reload), a new one for another page.
let held: CommentStore | null = null;
const storeFor = (artifactId: string): CommentStore => (held !== null && held.getSnapshot().artifactId === artifactId ? held : (held = createCommentStore(artifactId)));

export async function loader({ params, request }: LoaderFunctionArgs): Promise<Data> {
  const artifactId = params.artifactId ?? "";
  const sharing = new URL(request.url).searchParams.get("sharing") === "1";
  // One page, read by its id (R-0020 §3.1), not the whole list. An id that is not the person's, and another person's, are the same: nothing at this address.
  const [page, comments, preview] = await Promise.all([getPage(artifactId), getComments(artifactId), getPreview(artifactId)]);
  if (page === null) throw new Response("Not found", { status: 404 });
  const store = storeFor(artifactId);
  store.setThreads(comments.threads);
  store.setPage(page.state === "published" ? preview : null);
  // The access list is the owner's: the server answers a grantee as it answers a stranger, so nothing is asked for a page the person does not manage.
  const access = sharing && (page.role ?? "manage") === "manage" ? await getAccess(artifactId) : null;
  return { page, store, access };
}

const FAILED: Record<string, string> = {
  conflict: "Nothing was changed: the page is not as the view showed it. The view is current now.",
  taken_down_by_founder: "This page was removed by Spectral Plane, so only they can restore it.",
  not_found: "Nothing was changed: that page is not among yours.",
};
interface Outcome {
  ok: boolean;
  message: string;
}

/** What a write says when the route gave no words of its own: a refused form token, a request that did not go through. */
const NOT_DONE = "Nothing was saved. Reload the page and try again.";

export async function action({ request }: ActionFunctionArgs): Promise<Outcome> {
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "restore");
  const csrf = String(form.get("csrf") ?? "");
  const artifactId = String(form.get("artifactId") ?? "");
  if (intent === "visibility") {
    const to = form.get("visibility") === "public" ? "public" : "restricted";
    // Only the ticked box of "Make public…" says anything about visitors: a switch to private clears it, whatever the form says.
    const visitors = to === "public" && form.get("visitors") === "yes";
    const switched = await setVisibility(csrf, artifactId, to, to === "public" ? visitors : undefined);
    if (switched.ok) {
      if (to !== "public") return { ok: true, message: "The page is private. Its link now answers as an unknown link." };
      return { ok: true, message: visitors ? "The page is public. Anyone with its link can see it and change what it saves." : "The page is public. Anyone with its link can see it." };
    }
    return { ok: false, message: FAILED[switched.code] ?? "Nothing was changed. Please try again." };
  }
  // Sharing (T-0168): a person removed or a link revoked. The router reads the access list again after.
  if (intent === "remove-person" || intent === "revoke-invite") {
    const done = intent === "remove-person" ? await removePerson(csrf, artifactId, String(form.get("person") ?? "")) : await revokeInvite(csrf, artifactId, String(form.get("inviteId") ?? ""));
    if (done.ok) return { ok: true, message: intent === "remove-person" ? "Removed. They no longer have access." : "Revoked. That link no longer works." };
    return { ok: false, message: done.code === "not_found" ? "Nothing was changed: that is not there any more." : "Nothing was changed. Please try again." };
  }
  if (intent === "restore") {
    const done = await restorePage(csrf, artifactId, Number(form.get("putBackId")));
    return done.ok ? { ok: true, message: "The page is restored. Its link works again." } : { ok: false, message: FAILED[done.code] ?? "Nothing was changed. Please try again." };
  }
  // The writes of the commenting view. Each one is the person's own press, sent by the router, which then reads everything again. The
  // words of a refusal are the core's own.
  const store = storeFor(artifactId);
  const kind = intent === "reply" ? "reply" : intent === "comment" ? "comment" : "resolve";
  let done: Change;
  try {
    if (intent === "comment") {
      const anchor = String(form.get("anchor") ?? "");
      done = await addComment(csrf, artifactId, { text: String(form.get("text") ?? ""), version: Number(form.get("version")), anchor: anchor === "" ? null : anchor });
    } else if (intent === "reply") {
      done = await addComment(csrf, artifactId, { text: String(form.get("text") ?? ""), threadId: String(form.get("threadId") ?? "") });
    } else {
      done = await setCommentResolved(csrf, artifactId, String(form.get("threadId") ?? ""), form.get("resolved") === "true");
    }
  } catch {
    store.refused(kind, NOT_DONE);
    return { ok: false, message: NOT_DONE };
  }
  if (!done.ok) {
    const message = done.message ?? NOT_DONE;
    store.refused(kind, message);
    return { ok: false, message };
  }
  if (intent === "comment") store.saved({ number: Number(done.body.number), threadId: String(done.body.threadId) });
  else if (intent === "reply") store.replied(Number(form.get("number")) || null);
  else store.resolvedDone();
  return { ok: true, message: "Done." };
}

const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

/** How a comment came, when it is not a person's or a named agent's (the credential's own kind). */
const KINDS: Record<string, string> = { oauth: "Connected app", "key-secret": "Key", "account-key": "Key", "legacy-list": "Key" };

/** Who wrote a comment. Every name here is someone's claim, drawn as text. Your own comments read "You" (§6.3). */
function Writer({ comment, session }: { comment: CommentData; session: SessionData }) {
  const author = comment.author;
  if (author?.kind === "person") {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
        <Avatar className="size-5">
          {session.picture !== null && <AvatarImage src={session.picture} alt="" />}
          <AvatarFallback className="text-[10px]">{initial(session.name)}</AvatarFallback>
        </Avatar>
        <span>You</span>
        {typeof author.in === "string" && author.in !== "" && <Badge variant="outline">in {author.in}</Badge>}
      </div>
    );
  }
  const name = author?.kind === "agent" ? (typeof author.for === "string" && author.for !== "" ? `${author.name}, for ${author.for}` : author.name) : (comment.viaName ?? KINDS[comment.via] ?? "Agent");
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
      <BotIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      <span>{name}</span>
      {author === undefined && <Badge variant="outline">{KINDS[comment.via] ?? "Agent"}</Badge>}
    </div>
  );
}

const CHANGED_WORDS = "This part is in the same place as when the comment was written, but its text is not what the comment was written on. The recorded text below is.";

const NARROW = "(max-width: 767px)";
const subscribeNarrow = (listener: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
/** The phone layout (under 768 px): the tabs, and the compose card in a sheet. */
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => matchMedia(NARROW).matches);

const NOTE_BOX =
  "block w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

/** A refusal, in the core's own words. */
function Refusal({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

function Thread({ thread, view, store, session, live, canResolve, send }: { thread: ThreadData; view: ViewState; store: CommentStore; session: SessionData; live: boolean; canResolve: boolean; send: (fields: Record<string, string>) => void }) {
  const snapshot = typeof thread.anchor?.snapshot === "string" ? thread.anchor.snapshot : "The whole page";
  const replying = view.replyTo === thread.threadId;
  const writing = view.mode !== "idle" || view.replyTo !== null;
  return (
    <li
      id={`thread-${thread.number}`}
      data-thread={thread.number}
      aria-current={view.current === thread.number ? "true" : undefined}
      // A thread chosen by its bubble is brought into view once it is drawn (the phone's tab may have been hidden a moment ago).
      ref={(node) => {
        if (node !== null && store.takeScroll(thread.number)) node.scrollIntoView({ block: "nearest" });
      }}
      className={cn("space-y-2 rounded-md border bg-card p-3 text-card-foreground", thread.resolved && "opacity-75", view.current === thread.number && "ring-2 ring-ring")}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">#{thread.number}</Badge>
        {thread.resolved && <Badge variant="secondary">Resolved</Badge>}
        <span className="text-xs text-muted-foreground">on version {thread.version}</span>
        {view.lost.has(thread.number) && <Badge variant="outline" data-lost="">Not on this version</Badge>}
        {view.changed.has(thread.number) && (
          <Badge variant="outline" role="note" title={CHANGED_WORDS} aria-label={`Text changed since. ${CHANGED_WORDS}`} data-changed="">
            Text changed since
          </Badge>
        )}
      </div>
      <div>
        <div className="text-xs text-muted-foreground">as recorded</div>
        <blockquote className="mt-0.5 line-clamp-4 border-l-2 pl-2 text-sm break-words">{snapshot}</blockquote>
      </div>
      {thread.comments.map((comment) => (
        <div key={comment.commentId} className="space-y-1">
          <Writer comment={comment} session={session} />
          <p className="text-sm break-words whitespace-pre-wrap">{comment.body}</p>
        </div>
      ))}
      {replying && (
        <div className="space-y-2" data-reply-box="">
          <label className="block text-xs text-muted-foreground" htmlFor={`reply-${thread.number}`}>
            Your reply
          </label>
          <textarea id={`reply-${thread.number}`} className={NOTE_BOX} rows={3} autoFocus value={view.replyText} onChange={(event) => store.setReplyText(event.currentTarget.value)} />
          {view.error?.kind === "reply" && <Refusal message={view.error.message} />}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="max-md:h-10"
              disabled={view.pending || view.replyText.trim() === ""}
              onClick={() => {
                const reply = store.beginReply();
                if (reply !== null) send({ intent: "reply", threadId: reply.threadId, text: reply.text, number: String(thread.number) });
              }}
            >
              Send reply
            </Button>
            <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={view.pending} onClick={() => store.cancelReply()}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {live && !replying && (
        <div className="flex flex-wrap gap-2">
          {view.placed.has(thread.number) && (
            <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={writing} onClick={() => store.choose(thread.number, true)}>
              Show on page
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={view.mode !== "idle"} onClick={() => store.openReply(thread.threadId)}>
            Reply
          </Button>
          <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={() => store.copyRequest(thread)}>
            <ClipboardCopyIcon />
            Copy request
          </Button>
          {canResolve && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-10"
              disabled={view.pending}
              onClick={() => {
                if (store.beginResolve()) send({ intent: "resolve", threadId: thread.threadId, resolved: String(!thread.resolved) });
              }}
            >
              {thread.resolved ? "Reopen" : "Resolve"}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The part picked as it will be recorded, the note, and Save: one card on a wide screen, the bottom sheet's body on a phone. */
function ComposeFields({ view, store, save }: { view: ViewState; store: CommentStore; save: () => void }) {
  return (
    <div className="space-y-3" data-compose="">
      <div>
        <div className="text-xs text-muted-foreground">Pinned to, as recorded on this version:</div>
        <blockquote data-snapshot="" className="mt-0.5 line-clamp-4 border-l-2 pl-2 text-sm break-words">
          {view.pick?.text}
        </blockquote>
        <Button type="button" variant="outline" size="sm" className="mt-2 max-md:h-10" disabled={view.pick?.whole !== false} onClick={() => store.larger()}>
          Larger part
        </Button>
      </div>
      <div>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="compose-note">
          Your comment
        </label>
        <textarea id="compose-note" className={NOTE_BOX} rows={4} autoFocus value={view.note} onChange={(event) => store.setNote(event.currentTarget.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm max-md:min-h-10">
        <input type="checkbox" className="size-4 accent-primary" checked={view.tell} onChange={(event) => store.setTell(event.currentTarget.checked)} />
        Copy a request for my agent
      </label>
      {view.error?.kind === "comment" && <Refusal message={view.error.message} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="max-md:h-10" disabled={view.pending || view.note.trim() === ""} onClick={save}>
          Save
        </Button>
        <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={view.pending} onClick={() => store.cancel()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function Component() {
  const { page, store, access } = useLoaderData() as Data;
  const session = useRouteLoaderData("root") as SessionData;
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const narrow = useNarrow();
  const revalidator = useRevalidator();
  const fetcher = useFetcher<Outcome>();
  const writer = useFetcher<Outcome>();
  const [switching, setSwitching] = useState<PageData | null>(null);
  const [, setParams] = useSearchParams();
  // What the person may do here (R-0020 §5.3). A view role comments but does not resolve; only the owner sees the switch, the public address and Sharing.
  const role = page.role ?? "manage";
  const manages = role === "manage";
  const shown = view.threads.filter((thread) => view.showResolved || !thread.resolved);
  const open = view.threads.filter((thread) => !thread.resolved).length;
  const framed = page.state === "published" && view.version !== null;
  // While a note is being written the page is not in the document: a page can take keyboard focus whenever it likes, and nothing short
  // of its being gone keeps every keystroke in the app (see the store).
  const writing = view.mode === "composing" || view.replyTo !== null;
  const send = (fields: Record<string, string>) => void writer.submit({ ...fields, csrf: session.csrf, artifactId: page.id }, { method: "post" });
  const save = () => {
    const draft = store.beginSave();
    if (draft !== null) send({ intent: "comment", version: String(draft.version), text: draft.text, anchor: draft.anchor === null ? "" : JSON.stringify(draft.anchor) });
  };

  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (view.mode !== "idle") store.cancel();
        else if (view.replyTo !== null) store.cancelReply();
      }}
    >
      <Link to={page.folderId === null ? "/pages" : `/pages?folder=${page.folderId}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-md:min-h-10">
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        Pages
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight break-words">{page.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {manages ? (
              <VisibilityBadge page={page} />
            ) : (
              <>
                <span data-owner="">{page.ownerName ? `${page.ownerName}’s page` : "Shared with you"}</span>
                <Badge variant="outline" data-role={role}>
                  {role === "edit" ? "Can edit" : "Can view and comment"}
                </Badge>
              </>
            )}
            version {page.version} · {open} open{page.state !== "published" && " · " + (page.state === "archived" ? "archived" : "removed")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {framed && (
            <Button type="button" size="sm" className="max-md:h-10" disabled={view.mode !== "idle" || view.replyTo !== null || view.pending} onClick={() => store.startPick()}>
              <MessageSquarePlusIcon />
              Comment
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm max-md:min-h-10">
            <input type="checkbox" className="size-4 accent-primary" checked={view.showBubbles} disabled={!framed} onChange={(event) => store.setShowBubbles(event.currentTarget.checked)} />
            Show bubbles
          </label>
          <label className="flex items-center gap-2 text-sm max-md:min-h-10">
            <input type="checkbox" className="size-4 accent-primary" checked={view.showResolved} onChange={(event) => store.setShowResolved(event.currentTarget.checked)} />
            Show resolved
          </label>
          {framed && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-10"
              disabled={revalidator.state !== "idle" || writing}
              // The page and the comments are read again (an agent may have revised), then the frame is made again from the parent.
              onClick={() => void revalidator.revalidate().then(() => store.reload())}
            >
              <RefreshCwIcon />
              Reload
            </Button>
          )}
          {manages && page.state === "published" && (
            <Button asChild variant="outline" size="sm" className="max-md:h-10">
              <Link to="?sharing=1">
                <UsersIcon />
                Sharing
              </Link>
            </Button>
          )}
          {manages && page.state === "published" && (
            <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={fetcher.state !== "idle"} onClick={() => setSwitching(page)}>
              {page.visibility === "restricted" ? <GlobeIcon /> : <LockIcon />}
              {switchLabel(page)}
            </Button>
          )}
          {/* A restricted page has no public address: this view is where it opens, so there is nothing to open in a new tab. */}
          {manages && page.state === "published" && page.visibility === "public" && page.openUrl !== null && (
            <Button asChild variant="outline" size="sm" className="max-md:h-10">
              <a href={page.openUrl} target="_blank" rel="noopener noreferrer">
                Open page
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          )}
        </div>
      </div>

      {framed && (
        <div role="tablist" aria-label="Page or comments" className="mb-4 grid grid-cols-2 gap-1 rounded-md bg-muted p-1 md:hidden">
          {(["page", "comments"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={view.tab === name}
              className={cn("h-10 rounded-sm text-sm font-medium", view.tab === name ? "bg-background shadow-xs" : "text-muted-foreground")}
              onClick={() => store.setTab(name)}
            >
              {name === "page" ? "Page" : `Comments (${open})`}
            </button>
          ))}
        </div>
      )}

      {view.copied !== null && (
        <div role="status" data-copied="" className="mb-4 space-y-1 rounded-md border bg-card px-3 py-2 text-sm text-card-foreground">
          <p className="font-medium">
            {view.copied.ok ? "Copied." : "It could not be copied here. Select it below and copy it yourself."} Paste it into your agent&rsquo;s chat before you click in the page: a page can replace what is on the clipboard when it is clicked. What was copied:
          </p>
          <blockquote className="border-l-2 pl-2 break-words whitespace-pre-wrap" data-copied-text="">
            {view.copied.text}
          </blockquote>
        </div>
      )}

      <div className={cn("grid gap-6", framed && "lg:grid-cols-[minmax(0,1fr)_22.5rem]")}>
        {framed && (
          <section aria-label="Your page" className={cn("min-w-0", view.tab !== "page" && "max-md:hidden")}>
            {view.mode === "picking" && (
              <div role="status" data-hint="" className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-card px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">Click the part of the page you mean, or comment on the whole page.</span>
                <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={() => store.wholePage()}>
                  Whole page
                </Button>
                <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={() => store.cancel()}>
                  Cancel
                </Button>
              </div>
            )}
            <div className="overflow-hidden rounded-md border bg-card">
              {writing ? (
                <div data-frame-paused="" className="flex h-[70vh] min-h-96 items-center justify-center p-6 text-center text-sm text-muted-foreground max-md:h-[calc(100dvh-16rem)] max-md:min-h-72">
                  The page is put away while you write, so that it cannot take your typing. It comes back when you save or cancel.
                </div>
              ) : (
                // A box of its own for the page: the page's own markup, never ours. The header of the frame's address is the sandbox; the attribute says it again.
                <iframe
                  key={`${view.version}-${view.frameKey}`}
                  ref={store.attach}
                  onLoad={store.frameLoaded}
                  src={`/_frame/pages/${page.id}?v=${view.version}`}
                  sandbox="allow-scripts"
                  allow=""
                  referrerPolicy="no-referrer"
                  title="Your page"
                  className="block h-[70vh] min-h-96 w-full max-md:h-[calc(100dvh-16rem)] max-md:min-h-72"
                />
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Your page as published. Anything inside this box is the page&rsquo;s own. If the box shows an error or &ldquo;Not found&rdquo;, press Reload.
            </p>
          </section>
        )}

        <section aria-label="Comments" className={cn("min-w-0", framed && view.tab !== "comments" && "max-md:hidden")}>
          {page.state !== "published" && (
            <Card className="mb-4">
              <CardContent className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-sm">
                  {page.state === "archived" ? "This page is archived. Restore it to see it and to comment." : "This page was removed by Spectral Plane. Its comments can still be read here."}
                </p>
                {page.state === "archived" && page.putBackId !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="max-md:h-10"
                    disabled={fetcher.state !== "idle"}
                    onClick={() => void fetcher.submit({ csrf: session.csrf, artifactId: page.id, putBackId: String(page.putBackId) }, { method: "post" })}
                  >
                    <ArchiveRestoreIcon />
                    Restore
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          {fetcher.data && !fetcher.data.ok && (
            <p role="alert" className="mb-4 rounded-md border border-destructive px-4 py-2.5 text-sm text-destructive">
              {fetcher.data.message}
            </p>
          )}
          {fetcher.data?.ok === true && (
            <p role="status" className="mb-4 rounded-md border bg-muted/50 px-4 py-2.5 text-sm [overflow-wrap:anywhere]">
              {fetcher.data.message}
            </p>
          )}
          {view.error?.kind === "resolve" && <div className="mb-4"><Refusal message={view.error.message} /></div>}
          {view.error?.kind === "comment" && view.mode !== "composing" && <div className="mb-4"><Refusal message={view.error.message} /></div>}
          {view.mode === "composing" && !narrow && (
            <Card className="mb-4">
              <CardContent>
                <ComposeFields view={view} store={store} save={save} />
              </CardContent>
            </Card>
          )}
          {shown.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              {view.threads.length === 0 ? "No comments on this page yet." : "Every comment is resolved. Turn on Show resolved to read them."}
            </p>
          ) : (
            <ul className="space-y-3">
              {shown.map((thread) => (
                <Thread key={thread.threadId} thread={thread} view={view} store={store} session={session} live={framed} canResolve={role !== "view"} send={send} />
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Last published {when(page.updatedAt)}.</p>
        </section>
      </div>

      <Sheet open={narrow && view.mode === "composing"} onOpenChange={(next) => !next && store.cancel()}>
        <SheetContent
          side="bottom"
          // Cancel is in the card, and the sheet's own corner button is 16 px, too small for a thumb.
          showCloseButton={false}
          className="max-h-[90dvh] overflow-y-auto"
          // The note is where typing starts, not the first button.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("compose-note")?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>Comment</SheetTitle>
            <SheetDescription>Saved with your name on this page, for you and your agents to read.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <ComposeFields view={view} store={store} save={save} />
          </div>
        </SheetContent>
      </Sheet>
      {manages && <SharingDialog page={page} access={access} csrf={session.csrf} onClose={() => setParams({}, { replace: true })} />}
      <VisibilityDialog
        page={switching}
        onClose={() => setSwitching(null)}
        onConfirm={(p, to, visitors) => void fetcher.submit({ csrf: session.csrf, intent: "visibility", artifactId: p.id, visibility: to, ...(visitors ? { visitors: "yes" } : {}) }, { method: "post" })}
      />
    </div>
  );
}
