// The commenting view of one page (R-0019 §6, T-0119 read, T-0121 write). The page is drawn in a frame whose address the Worker serves
// (`/_frame/pages/<id>?v=<n>`): the frame's own header makes it a sandbox, and the app's policy lets it frame nothing else. Everything
// that comes from the page or from a note (titles, snapshots, quotes, notes, names) is drawn here as text, and no node of the stored
// page is ever put into this document.
import { startTransition, useCallback, useRef, useState, useSyncExternalStore } from "react";
import { ArchiveRestoreIcon, ArrowLeftIcon, ArrowRightLeftIcon, BotIcon, ClipboardCopyIcon, ExternalLinkIcon, GlobeIcon, LinkIcon, LockIcon, MessageSquareIcon, MessageSquarePlusIcon, MoreHorizontalIcon, RefreshCwIcon, TagIcon, UsersIcon, XIcon } from "lucide-react";
import { Link, useFetcher, useLoaderData, useRevalidator, useRouteLoaderData, useSearchParams, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { addComment, getAccess, movePagesToSpace, getComments, getPage, getPreview, getSpaces, removePerson, restorePage, revokeInvite, setCommentResolved, setVisibility, setVisitorsCanChange, type AccessData, type Change, type CommentData, type PageData, type SessionData, type SpaceData, type ThreadData } from "@/lib/api";
import { SpaceMoveDialog, type NotMoved } from "@/components/space-move-dialog";
import { canIn, moveTargets, pagesAddress } from "@/lib/spaces";
import { copyLink } from "@/lib/copy-link";
import { SharingDialog } from "@/components/sharing";
import { ShortAddress, ShortNameDialog } from "@/components/short-name";
import { sharingChange } from "@/lib/sharing-change";
import { switchLabel, VisibilityBadge, VisibilityDialog, VisitorsDialog } from "@/components/visibility";
import { createCommentStore, NARROW, type CommentStore, type ViewState } from "@/lib/comment-view";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

interface Data {
  page: PageData;
  store: CommentStore;
  /** Who has access, read only while the address asks for the Sharing dialog (`?sharing=1`) and the person owns the page. */
  access: AccessData | null;
  /** The shared space the page is in, or null for the person's own space: where "Pages" goes back to (T-0214). */
  spaceId: string | null;
  /** The shared spaces the person belongs to: what "Move to a space…" offers. */
  spaces: SpaceData[];
}

// One store for the page being viewed: the same one while the loader runs again (after Restore, Reload), a new one for another page.
let held: CommentStore | null = null;
const storeFor = (artifactId: string): CommentStore => (held !== null && held.getSnapshot().artifactId === artifactId ? held : (held = createCommentStore(artifactId)));

export async function loader({ params, request }: LoaderFunctionArgs): Promise<Data> {
  const artifactId = params.artifactId ?? "";
  const sharing = new URL(request.url).searchParams.get("sharing") === "1";
  // One page, read by its id (R-0020 §3.1), not the whole list. An id that is not the person's, and another person's, are the same: nothing at this address.
  const [page, comments, preview, spaces] = await Promise.all([getPage(artifactId), getComments(artifactId), getPreview(artifactId), getSpaces().catch((): SpaceData[] => [])]);
  if (page === null) throw new Response("Not found", { status: 404 });
  // No route says which space a page is in, but the one-page read answers only for the space it is asked about: the page is in the first space of the person's that does not answer "not found".
  // A person in no space is asked nothing more; a failed probe leaves the way back at Personal.
  const found = await Promise.all(spaces.map(async (s) => ((await getPage(artifactId, s.id).catch(() => null)) === null ? null : s.id)));
  const spaceId = found.find((id) => id !== null) ?? null;
  const store = storeFor(artifactId);
  store.setThreads(comments.threads);
  store.setPage(page.state === "published" ? preview : null);
  // The access list is the owner's: the server answers a grantee as it answers a stranger, so nothing is asked for a page the person does not manage.
  const access = sharing && (page.role ?? "manage") === "manage" ? await getAccess(artifactId) : null;
  return { page, store, access, spaceId, spaces };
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
  // The line about saved data (T-0252): only the setting is sent, with no `visibility`, so a page made private elsewhere stays private (T-0148).
  if (intent === "visitors") {
    const space = String(form.get("space") ?? "");
    const set = await setVisitorsCanChange(csrf, artifactId, true, space === "" ? null : space);
    if (set.ok) return { ok: true, message: "Anyone with the page's link can now change what it saves." };
    return { ok: false, message: FAILED[set.code] ?? "Nothing was changed. Please try again." };
  }
  // Sharing (T-0168): a person removed or a link revoked. The router reads the access list again after.
  if (intent === "remove-person" || intent === "revoke-invite") return await sharingChange(intent, csrf, artifactId, form);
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

/**
 * The still copy of the page (T-0185): the page's own document under a policy with no script, drawn as tall as the live page was and put
 * where the live frame was scrolled, inside a box that is ours. The box is what scrolls (wheel, touch, scrollbar); the frame in it
 * cannot take a click or the keyboard. The two numbers come from the live frame (checked, and used for this and nothing else); with none
 * the copy is as tall as the box and opens at the top.
 */
function StillCopy({ store, src }: { store: CommentStore; src: string }) {
  const place = useCallback(
    (node: HTMLDivElement | null) => {
      const at = store.pageScroll();
      if (node !== null && at !== null) node.scrollTop = at.y;
    },
    [store],
  );
  const size = store.pageScroll();
  return (
    <div
      ref={place}
      data-frame-still-box=""
      tabIndex={-1}
      // A click on the copy must not move the focus off the note.
      onMouseDown={(event) => event.preventDefault()}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
    >
      <iframe
        data-frame-still=""
        src={src}
        sandbox=""
        allow=""
        referrerPolicy="no-referrer"
        tabIndex={-1}
        aria-hidden="true"
        title="Your page, shown still"
        style={size === null ? undefined : { height: `${size.h}px` }}
        className={cn("pointer-events-none block min-h-full w-full", size === null && "h-full")}
      />
    </div>
  );
}

/**
 * One thread with its actions: the same component in the comments list and in the popover beside a bubble (`inPopover`), so the rules are one.
 * A reply is written where the thread is shown: in the popover while it holds this thread, in the list otherwise.
 */
function Thread({ thread, view, store, session, live, canResolve, send, showOnPage, inPopover = false }: { thread: ThreadData; view: ViewState; store: CommentStore; session: SessionData; live: boolean; canResolve: boolean; send: (fields: Record<string, string>) => void; showOnPage: (number: number) => void; inPopover?: boolean }) {
  const snapshot = typeof thread.anchor?.snapshot === "string" ? thread.anchor.snapshot : "The whole page";
  const replying = view.replyTo === thread.threadId && (inPopover || view.popover?.number !== thread.number);
  const writing = view.mode !== "idle" || view.replyTo !== null;
  // The button pressed is about to leave (the reply box goes): the focus moves to the popover itself first, so it never falls to <body>.
  const keepFocus = (button: HTMLElement) => {
    if (inPopover) button.closest<HTMLElement>("[data-popover]")?.focus();
  };
  return (
    <li
      id={inPopover ? undefined : `thread-${thread.number}`}
      {...(inPopover ? { "data-popover-thread": thread.number } : { "data-thread": thread.number })}
      aria-current={!inPopover && view.current === thread.number ? "true" : undefined}
      // A thread chosen by its bubble is brought into view once it is drawn (the phone's tab may have been hidden a moment ago).
      ref={(node) => {
        if (!inPopover && node !== null && store.takeScroll(thread.number)) node.scrollIntoView({ block: "nearest" });
      }}
      className={cn("space-y-2 text-card-foreground", !inPopover && "rounded-md border bg-card p-3", thread.resolved && "opacity-75", !inPopover && view.current === thread.number && "ring-2 ring-ring")}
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
              onClick={(event) => {
                keepFocus(event.currentTarget);
                const reply = store.beginReply();
                if (reply !== null) send({ intent: "reply", threadId: reply.threadId, text: reply.text, number: String(thread.number) });
              }}
            >
              Send reply
            </Button>
            <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={view.pending}
              onClick={(event) => {
                keepFocus(event.currentTarget);
                store.cancelReply();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {inPopover && view.error?.kind === "resolve" && <Refusal message={view.error.message} />}
      {live && !replying && (
        <div className="flex flex-wrap gap-2">
          {!inPopover && view.placed.has(thread.number) && (
            <Button type="button" variant="outline" size="sm" className="max-md:h-10" disabled={writing} onClick={() => showOnPage(thread.number)}>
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
  const { page, store, access, spaceId, spaces } = useLoaderData() as Data;
  const session = useRouteLoaderData("root") as SessionData;
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const narrow = useNarrow();
  const revalidator = useRevalidator();
  const fetcher = useFetcher<Outcome>();
  const writer = useFetcher<Outcome>();
  const [switching, setSwitching] = useState<PageData | null>(null);
  // "Let visitors change data…", asked for from the line about saved data (T-0252).
  const [allowing, setAllowing] = useState<PageData | null>(null);
  // "Move to a space…" (T-0214's dialog), open or not.
  const [moving, setMoving] = useState(false);
  // "Short name…" (T-0246), open or not.
  const [naming, setNaming] = useState(false);
  // The box of the page area: the popover keeps inside it.
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  // The copied-request notice the person closed: it stays closed until another request is copied (a new object).
  const [closedNotice, setClosedNotice] = useState<object | null>(null);
  // What Copy link just did (T-0188), said in a notice under the toolbar; set by the click.
  const [linkSaid, setLinkSaid] = useState<{ ok: boolean; text: string; n: number } | null>(null);
  const [, setParams] = useSearchParams();
  // The comments are closed on every visit (T-0180): leaving the screen closes them again, so the store held for the next visit starts shut.
  const leave = useCallback((node: HTMLDivElement | null) => (node === null ? undefined : () => store.setTab("page")), [store]);
  // What the person may do here (R-0020 §5.3). A view role comments but does not resolve; only the owner sees the switch, the public address and Sharing.
  const role = page.role ?? "manage";
  const manages = role === "manage";
  const shown = view.threads.filter((thread) => view.showResolved || !thread.resolved);
  const open = view.threads.filter((thread) => !thread.resolved).length;
  const framed = page.state === "published" && view.version !== null;
  // While a note is being written the page is not in the document: a page can take keyboard focus whenever it likes, and nothing short
  // of its being gone keeps every keystroke in the app (see the store).
  const writing = view.mode === "composing" || view.replyTo !== null;
  // The comments are a panel beside the page on a wide screen and a sheet over it on a phone. They are open when the person opened them
  // (the store's tab, which a pin or a saved comment sets too), and on a wide screen also while a note is being written, because the
  // note's card is in them. On a phone the note has a sheet of its own.
  const panelOpen = framed && (view.tab === "comments" || (!narrow && view.mode === "composing"));
  // Every action has a number, given as it starts: words that come after a read are drawn only if no newer action has started since (T-0261).
  const actions = useRef(0);
  const change = (fields: Record<string, string>) => {
    actions.current += 1;
    void fetcher.submit({ ...fields, csrf: session.csrf }, { method: "post" });
  };
  const send = (fields: Record<string, string>) => {
    actions.current += 1;
    void writer.submit({ ...fields, csrf: session.csrf, artifactId: page.id }, { method: "post" });
  };
  const save = () => {
    const draft = store.beginSave();
    if (draft !== null) send({ intent: "comment", version: String(draft.version), text: draft.text, anchor: draft.anchor === null ? "" : JSON.stringify(draft.anchor) });
  };
  const startComment = () => {
    store.startPick();
    // The page has to be in reach to pick a part of it: the phone's sheet is put away.
    if (narrow) store.setTab("page");
  };
  const showOnPage = (number: number) => {
    store.choose(number, true);
    if (narrow) store.setTab("page");
  };
  const published = page.state === "published";
  // The owner works the controls of their own page whatever visitors may do (T-0250), so say what a guest on the link cannot do (T-0252).
  const viewOnlyData = manages && framed && page.visibility === "public" && !page.visitorsCanChange && view.hasData;
  const hasOpenPage = manages && published && page.visibility === "public" && page.openUrl !== null;
  // The same offer rule as the Pages list: the person owns the page in Personal, or is Admin of its space, and there is a place to move it to.
  const moveTo = moveTargets(spaces, spaceId);
  // A space that forbids public pages (T-0220, T-0212 S-1): a private page there is not offered "Make public…". The server refuses it anyway.
  const noPublic = page.visibility === "restricted" && spaceId !== null && spaces.find((x) => x.id === spaceId)?.publicPages === false;
  const canMoveSpace = manages && published && canIn(spaceId === null ? null : (spaces.find((x) => x.id === spaceId) ?? null), spaces).moveSpace;
  // After a move the router reads the page again: it answers in its new space, so "Pages" leads back to that space's list. The person stays on the page.
  async function moveToSpace(to: string | null): Promise<NotMoved[]> {
    const sayLater = begin();
    const answer = await movePagesToSpace(session.csrf, [page.id], to);
    const result = answer.ok ? answer.results.get(page.id) : undefined;
    if (result?.ok === true) {
      const name = to === null ? "Personal" : (spaces.find((x) => x.id === to)?.name ?? "the space");
      await revalidator.revalidate();
      sayLater(true, `Moved to ${name}.`);
      return [];
    }
    return [{ title: page.title, message: (answer.ok ? (result?.ok === false ? result.message : null) : answer.message) ?? "Nothing was moved. Please try again." }];
  }
  // The thread of a bubble just pressed, in a popover beside it (a wide screen; a phone has the sheet). The thread is the app's own, by its number.
  const popped = !narrow && framed && view.popover !== null ? (view.threads.find((thread) => thread.number === view.popover?.number) ?? null) : null;

  const comments = (
    <section aria-label="Comments" className="min-w-0" data-comments="">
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
                onClick={() => change({ artifactId: page.id, putBackId: String(page.putBackId) })}
              >
                <ArchiveRestoreIcon />
                Restore
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      {view.error?.kind === "resolve" && <div className="mb-4"><Refusal message={view.error.message} /></div>}
      {view.error?.kind === "comment" && view.mode !== "composing" && (
        <div className="mb-4 space-y-2">
          <Refusal message={view.error.message} />
          {view.note.trim() !== "" && (
            <blockquote className="border-l-2 pl-2 text-sm break-words whitespace-pre-wrap" data-kept-note="">
              <span className="block text-xs text-muted-foreground">Your note, kept for when you pick the part again:</span>
              {view.note}
            </blockquote>
          )}
        </div>
      )}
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
            <Thread key={thread.threadId} thread={thread} view={view} store={store} session={session} live={framed} canResolve={role !== "view"} send={send} showOnPage={showOnPage} />
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Last published {when(page.updatedAt)}.</p>
    </section>
  );

  const begin = () => {
    const mine = ++actions.current;
    return (ok: boolean, text: string) => {
      if (mine !== actions.current) return;
      // In a transition, so words said after a read are drawn with the page that was read, not one frame before it (T-0261).
      startTransition(() => setLinkSaid((was) => ({ ok, text, n: (was?.n ?? 0) + 1 })));
    };
  };
  /** An action whose words are known at once (Copy link). */
  const say = (ok: boolean, text: string) => begin()(ok, text);
  // Not while the page is read again after a change: the words and the view they speak of are drawn together (T-0261).
  const status = fetcher.state === "loading" ? undefined : fetcher.data;
  const notice = view.copied !== null && view.copied !== closedNotice ? view.copied : null;

  return (
    <div
      ref={leave}
      className="flex h-dvh flex-col overflow-hidden bg-background text-foreground"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (view.mode !== "idle") store.cancel();
        // A reply with words in it, in the popover, is kept (the popover's own Escape rule); the list's reply and an empty one still end.
        else if (view.replyTo !== null && !(view.popover !== null && view.replyText.trim() !== "")) store.cancelReply();
      }}
    >
      <header className="flex flex-nowrap items-center gap-x-2 border-b px-2 py-1.5 md:px-3" data-toolbar="">
        <Link to={pagesAddress(spaceId, { folder: page.folderId })} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground max-md:h-10">
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          <span className="max-md:sr-only">Pages</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-heading text-base font-semibold" title={page.title}>
          {page.title}
        </h1>
        {/* The bar is one row at every width (T-0218): the title is what gives way, and what does not fit is in the menu, by breakpoint. */}
        <div className="flex shrink-0 items-center gap-x-2 text-sm text-muted-foreground max-md:text-xs">
          {manages ? (
            <VisibilityBadge page={page} />
          ) : (
            <>
              <span data-owner="" className="max-w-40 truncate bar-narrow:hidden">{page.ownerName ? `${page.ownerName}’s page` : "Shared with you"}</span>
              <Badge variant="outline" data-role={role} className="bar-small:hidden">
                {role === "edit" ? "Can edit" : "Can view and comment"}
              </Badge>
            </>
          )}
          <Badge variant={manages && page.visibility !== "restricted" ? "secondary" : "outline"} data-version="" className="bar-narrow:sr-only">
            version {page.version}
            {!published && " · " + (page.state === "archived" ? "archived" : "removed")}
          </Badge>
          {/* The same tag as the visibility one beside it (T-0222). The button is the touch area (40 px high on a phone, invisible); the tag drawn in it is the Badge itself. */}
          {framed && (
            <button
              id="comments-toggle"
              type="button"
              aria-expanded={panelOpen}
              onClick={() => store.setTab(panelOpen ? "page" : "comments")}
              className="group inline-flex cursor-pointer items-center outline-none bar-tiny:hidden max-md:min-h-10"
            >
              <Badge
                variant={manages && page.visibility !== "restricted" ? "secondary" : "outline"}
                className="group-hover:bg-accent group-hover:text-accent-foreground group-focus-visible:border-ring group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50 group-aria-expanded:bg-primary group-aria-expanded:text-primary-foreground"
              >
                <MessageSquareIcon />
                Comments ({open})
              </Badge>
            </button>
          )}
        </div>
        {published && (
          <Button type="button" variant="outline" size="sm" className="shrink-0 max-md:hidden" onClick={() => copyLink(page, say)}>
            <LinkIcon />
            Copy link
          </Button>
        )}
        {framed && (
          <Button type="button" size="sm" className="shrink-0 max-md:h-10 bar-narrow:hidden" disabled={view.mode !== "idle" || view.replyTo !== null || view.pending} onClick={startComment}>
            <MessageSquarePlusIcon />
            Comment
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 max-md:size-10" aria-label="More">
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-56"
            // "Add a comment" starts picking (or a note): focus going back to the More button, late, would take it from the note's field.
            onCloseAutoFocus={(event) => {
              if (view.mode !== "idle") event.preventDefault();
            }}
          >
            {/* Four parts (T-0218, T-0226): the page itself, its comments, where it is kept, and who can reach it. A part with nothing for this person is not drawn, separator included. */}
            {(hasOpenPage || published || framed) && (
              <DropdownMenuGroup>
                {hasOpenPage && (
                  <DropdownMenuItem asChild>
                    <a href={page.openUrl ?? undefined} target="_blank" rel="noopener noreferrer">
                      <ExternalLinkIcon />
                      Open page
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </DropdownMenuItem>
                )}
                {published && (
                  <DropdownMenuItem onSelect={() => copyLink(page, say)}>
                    <LinkIcon />
                    Copy link
                  </DropdownMenuItem>
                )}
                {framed && (
                  <DropdownMenuItem
                    disabled={revalidator.state !== "idle" || writing}
                    // The page and the comments are read again (an agent may have revised), then the frame is made again from the parent.
                    onSelect={() => void revalidator.revalidate().then(() => store.reload())}
                  >
                    <RefreshCwIcon />
                    Reload
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            )}
            {(hasOpenPage || published || framed) && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              <DropdownMenuLabel>Comments</DropdownMenuLabel>
              {framed && (
                <DropdownMenuItem disabled={view.mode !== "idle" || view.replyTo !== null || view.pending} onSelect={startComment}>
                  <MessageSquarePlusIcon />
                  Add a comment
                </DropdownMenuItem>
              )}
              <DropdownMenuCheckboxItem checked={view.showBubbles} disabled={!framed} onSelect={(event) => event.preventDefault()} onCheckedChange={(on) => store.setShowBubbles(on === true)}>
                Show bubbles
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={view.showResolved} onSelect={(event) => event.preventDefault()} onCheckedChange={(on) => store.setShowResolved(on === true)}>
                Show resolved
              </DropdownMenuCheckboxItem>
              {framed && (
                <DropdownMenuItem onSelect={() => store.setTab("comments")}>
                  <MessageSquareIcon />
                  All comments ({open})
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            {(canMoveSpace || page.domain !== undefined) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Organize</DropdownMenuLabel>
                  {canMoveSpace && (
                    <DropdownMenuItem onSelect={() => setMoving(true)}>
                      <ArrowRightLeftIcon />
                      Move to a space…
                    </DropdownMenuItem>
                  )}
                  {page.domain !== undefined && (
                    <DropdownMenuItem onSelect={() => setNaming(true)}>
                      <TagIcon />
                      Short name…
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
              </>
            )}
            {manages && published && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Access</DropdownMenuLabel>
                  <DropdownMenuItem asChild>
                    <Link to="?sharing=1">
                      <UsersIcon />
                      Sharing
                    </Link>
                  </DropdownMenuItem>
                  {!noPublic && (
                    <DropdownMenuItem disabled={fetcher.state !== "idle"} onSelect={() => setSwitching(page)}>
                      {page.visibility === "restricted" ? <GlobeIcon /> : <LockIcon />}
                      {switchLabel(page)}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <ShortAddress page={page} say={say} className="border-b px-3 md:py-0.5" />

      {viewOnlyData && (
        <div data-view-only-data="" className="flex items-center gap-x-2 border-b px-3 py-0.5 text-sm text-muted-foreground max-md:text-xs">
          <p className="min-w-0 py-1">Visitors can&rsquo;t change this page&rsquo;s data.</p>
          <Button type="button" variant="link" size="sm" className="h-auto shrink-0 px-0 py-1 max-md:min-h-10 max-md:text-xs" disabled={fetcher.state !== "idle"} onClick={() => setAllowing(page)}>
            Allow…
          </Button>
        </div>
      )}

      {status && !status.ok && (
        <p role="alert" className="border-b border-destructive px-3 py-1.5 text-sm text-destructive">
          {status.message}
        </p>
      )}
      {linkSaid !== null && (
        // A success goes away by itself: a CSS animation of 2 s delay ends, and the notice is dropped on its end (no timer). A failure stays.
        // The count in the key makes a second copy show it again from the start.
        <p
          key={linkSaid.n}
          role={linkSaid.ok ? "status" : "alert"}
          data-link-notice=""
          className={`border-b bg-muted/50 px-3 py-1.5 text-sm [overflow-wrap:anywhere]${linkSaid.ok ? " notice-away" : ""}`}
          onAnimationEnd={linkSaid.ok ? () => setLinkSaid(null) : undefined}
        >
          {linkSaid.text}
        </p>
      )}
      {status?.ok === true && (
        <p role="status" className="border-b bg-muted/50 px-3 py-1.5 text-sm [overflow-wrap:anywhere]">
          {status.message}
        </p>
      )}

      {framed ? (
        <div className="flex min-h-0 flex-1">
          <section aria-label="Your page" className="relative flex min-w-0 flex-1 flex-col">
            {view.mode === "picking" && (
              <div role="status" data-hint="" className="flex items-center gap-x-2 border-b bg-card px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate max-md:hidden" title="Click the part of the page you mean, or comment on the whole page.">
                  Click the part of the page you mean, or comment on the whole page.
                </span>
                <span className="min-w-0 flex-1 md:hidden">Tap a part, or</span>
                <Button type="button" variant="outline" size="sm" className="shrink-0 max-md:h-10" onClick={() => store.wholePage()}>
                  Whole page
                </Button>
                <Button type="button" variant="outline" size="sm" className="shrink-0 max-md:h-10" onClick={() => store.cancel()}>
                  Cancel
                </Button>
              </div>
            )}
            <div ref={setPageArea} className="relative min-h-0 flex-1">
              {popped !== null && view.popover !== null && (
                <Popover open onOpenChange={(next) => !next && store.closePopover()}>
                  <PopoverAnchor
                    aria-hidden="true"
                    className="pointer-events-none absolute"
                    style={view.popover.at === null ? { left: "50%", top: 0, width: 0, height: 0 } : { left: view.popover.at.x, top: view.popover.at.y, width: view.popover.at.w, height: view.popover.at.h }}
                  />
                  <PopoverContent
                    key={popped.threadId}
                    side="bottom"
                    collisionBoundary={pageArea ?? undefined}
                    collisionPadding={8}
                    aria-label={`Comment ${popped.number}`}
                    data-popover=""
                    // No trigger to go back to: the focus goes to the page's frame (where the bubble was pressed), or the Comments button when there
                    // is none. A press that put the focus on something else (a button, a field) keeps it.
                    onCloseAutoFocus={(event) => {
                      event.preventDefault();
                      const now = document.activeElement;
                      if (now !== null && now !== document.body) return;
                      if (!store.focusFrame(popped.number)) document.getElementById("comments-toggle")?.focus();
                    }}
                    // A reply with words in it is not lost to Escape either: the first Escape leaves the popover open (Cancel or the close button end it).
                    onEscapeKeyDown={(event) => view.replyTo !== null && view.replyText.trim() !== "" && event.preventDefault()}
                    // A reply being written is not lost to a stray press: the frame is a still copy while it is written.
                    onInteractOutside={(event) => view.replyTo !== null && event.preventDefault()}
                  >
                    <Button type="button" variant="ghost" size="icon" className="absolute top-1 right-1 size-7 max-md:size-10" aria-label="Close comment" onClick={() => store.closePopover()}>
                      <XIcon />
                    </Button>
                    <ul className="pr-6">
                      <Thread thread={popped} view={view} store={store} session={session} live={framed} canResolve={role !== "view"} send={send} showOnPage={showOnPage} inPopover />
                    </ul>
                  </PopoverContent>
                </Popover>
              )}
              {writing ? (
                // While a note is written the page is a still copy (T-0185): the same document under a policy with no script, so it cannot take the keyboard.
                // No ref and no load handler (nothing talks to it), not focusable, and clicks cannot land in it.
                <div className="flex h-full flex-col">
                  <p data-frame-still-note="" className="border-b bg-card px-3 py-1.5 text-sm text-muted-foreground">
                    The page is shown without its scripts while you write.
                  </p>
                  <StillCopy key={`still-${view.version}-${view.frameKey}`} store={store} src={`/_frame/pages/${page.id}?v=${view.version}&still=1`} />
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
                  className="block h-full w-full"
                />
              )}
            </div>
            <p className="sr-only">Your page as published. Anything inside this box is the page&rsquo;s own. If the box shows an error or &ldquo;Not found&rdquo;, press Reload in the menu.</p>
            {notice !== null && (
              <div role="status" data-copied="" className="absolute inset-x-3 bottom-3 max-h-40 space-y-1 overflow-y-auto rounded-md border bg-card px-3 py-2 text-sm text-card-foreground shadow-lg">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 font-medium">
                    {notice.ok ? "Copied." : "It could not be copied here. Select it below and copy it yourself."} Paste it into your agent&rsquo;s chat before you click in the page: a page can replace what is on the clipboard when it is clicked. What was copied:
                  </p>
                  <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Close this notice" onClick={() => setClosedNotice(notice)}>
                    <XIcon />
                  </Button>
                </div>
                <blockquote className="border-l-2 pl-2 break-words whitespace-pre-wrap" data-copied-text="">
                  {notice.text}
                </blockquote>
              </div>
            )}
          </section>
          {!narrow && panelOpen && <aside className="w-[22.5rem] shrink-0 overflow-y-auto border-l p-3" data-panel="">{comments}</aside>}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6">{comments}</div>
        </div>
      )}

      <Sheet open={narrow && framed && view.tab === "comments" && view.mode !== "composing"} onOpenChange={(next) => !next && store.setTab("page")}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="h-[85dvh] gap-0 rounded-t-lg"
          // The sheet has no trigger of its own: the focus goes back to the Comments button.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("comments-toggle")?.focus();
          }}
        >
          <SheetHeader className="flex-row items-center justify-between border-b py-2">
            <SheetTitle>Comments ({open})</SheetTitle>
            <SheetDescription className="sr-only">The comments on this page.</SheetDescription>
            <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => store.setTab("page")}>
              Back to the page
            </Button>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{comments}</div>
        </SheetContent>
      </Sheet>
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
      {naming && (
        <ShortNameDialog
          page={page}
          csrf={session.csrf}
          space={spaceId}
          start={() => {
            const sayLater = begin();
            return async (name) => {
              await revalidator.revalidate();
              sayLater(true, name === null ? "The short name is removed." : "The short name is saved.");
            };
          }}
          onClose={() => setNaming(false)}
        />
      )}
      {moving && <SpaceMoveDialog pages={[page]} targets={moveTo} run={moveToSpace} onClose={() => setMoving(false)} />}
      <VisitorsDialog
        page={allowing}
        onClose={() => setAllowing(null)}
        onConfirm={(p) => change({ intent: "visitors", artifactId: p.id, space: spaceId ?? "" })}
      />
      <VisibilityDialog
        page={switching}
        onClose={() => setSwitching(null)}
        onConfirm={(p, to, visitors) => change({ intent: "visibility", artifactId: p.id, visibility: to, ...(visitors ? { visitors: "yes" } : {}) })}
      />
    </div>
  );
}
