// The commenting view of one page (R-0019 §6, T-0119; B2: read-only). The page is drawn in a frame whose address the Worker serves
// (`/_frame/pages/<id>?v=<n>`): the frame's own header makes it a sandbox, and the app's policy lets it frame nothing else. Everything
// that comes from the page or from a note (titles, snapshots, quotes, notes, names) is drawn here as text, and no node of the stored
// page is ever put into this document.
import { useSyncExternalStore } from "react";
import { ArchiveRestoreIcon, ArrowLeftIcon, BotIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { Link, useFetcher, useLoaderData, useRevalidator, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getComments, getPages, getPreview, restorePage, type CommentData, type PageData, type SessionData, type ThreadData } from "@/lib/api";
import { createCommentStore, type CommentStore, type ViewState } from "@/lib/comment-view";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

interface Data {
  page: PageData;
  store: CommentStore;
}

// One store for the page being viewed: the same one while the loader runs again (after Restore, Reload), a new one for another page.
let held: CommentStore | null = null;
const storeFor = (artifactId: string): CommentStore => (held !== null && held.getSnapshot().artifactId === artifactId ? held : (held = createCommentStore(artifactId)));

export async function loader({ params }: LoaderFunctionArgs): Promise<Data> {
  const artifactId = params.artifactId ?? "";
  // An id that is not among the person's pages, and another person's, are the same: nothing at this address.
  const [{ pages }, comments, preview] = await Promise.all([getPages(null), getComments(artifactId), getPreview(artifactId)]);
  const page = pages.find((p) => p.id === artifactId);
  if (page === undefined) throw new Response("Not found", { status: 404 });
  const store = storeFor(artifactId);
  store.setThreads(comments.threads);
  store.setPage(page.state === "published" ? preview : null);
  return { page, store };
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

export async function action({ request }: ActionFunctionArgs): Promise<Outcome> {
  const form = await request.formData();
  const done = await restorePage(String(form.get("csrf") ?? ""), String(form.get("artifactId") ?? ""), Number(form.get("putBackId")));
  return done.ok ? { ok: true, message: "The page is restored. Its link works again." } : { ok: false, message: FAILED[done.code] ?? "Nothing was changed. Please try again." };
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

function Thread({ thread, view, store, session }: { thread: ThreadData; view: ViewState; store: CommentStore; session: SessionData }) {
  const snapshot = typeof thread.anchor?.snapshot === "string" ? thread.anchor.snapshot : "The whole page";
  return (
    <li id={`thread-${thread.number}`} data-thread={thread.number} aria-current={view.current === thread.number ? "true" : undefined} className={cn("space-y-2 rounded-md border bg-card p-3 text-card-foreground", thread.resolved && "opacity-75", view.current === thread.number && "ring-2 ring-ring")}>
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
      {view.placed.has(thread.number) && (
        <div>
          <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={() => store.choose(thread.number, true)}>
            Show on page
          </Button>
        </div>
      )}
    </li>
  );
}

export function Component() {
  const { page, store } = useLoaderData() as Data;
  const session = useRouteLoaderData("root") as SessionData;
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const revalidator = useRevalidator();
  const fetcher = useFetcher<Outcome>();
  const shown = view.threads.filter((thread) => view.showResolved || !thread.resolved);
  const open = view.threads.filter((thread) => !thread.resolved).length;
  const framed = page.state === "published" && view.version !== null;

  return (
    <div>
      <Link to={page.folderId === null ? "/pages" : `/pages?folder=${page.folderId}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-md:min-h-10">
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        Pages
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight break-words">{page.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            version {page.version} · {open} open{page.state !== "published" && " · " + (page.state === "archived" ? "archived" : "removed")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
              disabled={revalidator.state !== "idle"}
              // The page and the comments are read again (an agent may have revised), then the frame is made again from the parent.
              onClick={() => void revalidator.revalidate().then(() => store.reload())}
            >
              <RefreshCwIcon />
              Reload
            </Button>
          )}
          {page.state === "published" && page.openUrl !== null && (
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

      <div className={cn("grid gap-6", framed && "lg:grid-cols-[minmax(0,1fr)_22.5rem]")}>
        {framed && (
          <section aria-label="Your page">
            <div className="overflow-hidden rounded-md border bg-card">
              {/* A box of its own for the page: the page's own markup, never ours. The header of the frame's address is the sandbox; the attribute says it again. */}
              <iframe
                key={`${view.version}-${view.frameKey}`}
                ref={store.attach}
                onLoad={store.frameLoaded}
                src={`/_frame/pages/${page.id}?v=${view.version}`}
                sandbox="allow-scripts"
                allow=""
                referrerPolicy="no-referrer"
                title="Your page"
                className="block h-[70vh] min-h-96 w-full"
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Your page as published. Anything inside this box is the page&rsquo;s own. If the box shows an error or &ldquo;Not found&rdquo;, press Reload.
            </p>
          </section>
        )}

        <section aria-label="Comments" className="min-w-0">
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
          {shown.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              {view.threads.length === 0 ? "No comments on this page yet." : "Every comment is resolved. Turn on Show resolved to read them."}
            </p>
          ) : (
            <ul className="space-y-3">
              {shown.map((thread) => (
                <Thread key={thread.threadId} thread={thread} view={view} store={store} session={session} />
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Last published {when(page.updatedAt)}.</p>
        </section>
      </div>
    </div>
  );
}
