import { startTransition, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ArchiveIcon, BotIcon, ChevronRightIcon, FolderPlusIcon, KeyRoundIcon, LayoutTemplateIcon, SearchIcon, SearchXIcon, XIcon } from "lucide-react";
import { Form, Link, replace, useFetcher, useLoaderData, useNavigate, useRevalidator, useRouteLoaderData, useSearchParams, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { keepInWindow } from "@/lib/drag";
import { DeleteFolderDialog, MoveDialog, NameDialog, refusedWords } from "@/components/folder-dialogs";
import { BulkBar } from "@/components/bulk-bar";
import { BulkDialog, type BulkAction, type BulkKind } from "@/components/bulk-dialog";
import { FolderCard } from "@/components/folder-card";
import { MakeKeyDialog } from "@/components/make-key-dialog";
import { Notices, dismiss } from "@/components/notices";
import { PageCard } from "@/components/page-card";
import { PinnedStrip } from "@/components/pinned-strip";
import { copyLink } from "@/lib/copy-link";
import { Planet, Star } from "@/components/planet";
import { SharingDialog } from "@/components/sharing";
import { ShortNameDialog } from "@/components/short-name";
import { SpacePicker } from "@/components/space-picker";
import { SpaceMoveDialog, type NotMoved } from "@/components/space-move-dialog";
import { sharingChange } from "@/lib/sharing-change";
import { VisibilityDialog, VisitorsDialog } from "@/components/visibility";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  archivePage,
  bulkPages,
  deleteFolder,
  getAccess,
  getFolders,
  getLanding,
  getPages,
  getSharedPages,
  getSpaces,
  getDomainSpace,
  makeFolder,
  moveItems,
  movePagesToSpace,
  renameFolder,
  restorePage,
  setPinned,
  setVisibility,
  setVisitorsCanChange,
  type Change,
  type AccessData,
  type FolderData,
  type LandingData,
  type PageData,
  type SharedPageData,
  type SpaceData,
  type SessionData,
} from "@/lib/api";
import { idsOf, isWithin, itemKey, MOVE_MAX, pathLabel, pathTo } from "@/lib/folders";
import { folderKeyboardCoordinates } from "@/lib/keyboard-targets";
import { canIn, moveTargets, pagesAddress } from "@/lib/spaces";
import { cn } from "@/lib/utils";

interface Listed {
  pages: PageData[];
  folders: FolderData[];
  /** The folder the address opens (`?folder=`), or null at the top level. */
  place: string | null;
  /** The address named a folder that is not among the person's. */
  placeMissing: boolean;
  /** The search text as it is in the address, or null. */
  q: string | null;
  /** The server refused the text (empty, or over 100 characters). */
  refused: boolean;
  /** The notices for a person just signed in, or null. */
  landing: LandingData | null;
  /** The pages other people shared with the person (T-0169), filtered by the same search; empty for most people. */
  shared: SharedPageData[];
  /** The address names the Shared with me tab (`?tab=shared`), so a reload and Back stay on it. */
  onShared: boolean;
  /** The page whose Sharing dialog the address asks for (`?sharing=<id>`) and who has access to it; null when none, or the page is not one the person may share. */
  sharing: { pageId: string; access: AccessData } | null;
  /** The shared spaces the person belongs to, with their own role in each. */
  spaces: SpaceData[];
  /** The space the address names (`?space=`), or null for the personal space. */
  space: SpaceData | null;
  /** The address names a space the person has no role in, or that does not exist (the two are the same answer): nothing of it is asked for. */
  spaceMissing: boolean;
}

/** The search lives in the address (`?q=`), so it survives a reload and Back; the server filters by title. */
export async function loader({ request }: LoaderFunctionArgs): Promise<Listed> {
  const search = new URL(request.url).searchParams;
  // A connected domain's "Sign in" (T-0273): the name becomes the person's space, or their usual screen, and leaves the address. The history entry is replaced.
  const domain = search.get("domain");
  if (domain !== null) throw replace(pagesAddress(await getDomainSpace(domain).catch(() => null)));
  const q = search.get("q");
  // Shared with me belongs to the person, not to a space: it is read only for the personal space.
  const ask = (id: string | null) => Promise.all([getPages(q, id), getFolders(id), id === null ? getLanding(search) : null, id === null ? getSharedPages(q) : []]);
  // The personal space is no `space` at all: its requests do not wait for the list of spaces, and a failure of that list leaves the personal screen working with the picker showing Personal only.
  // A name that is not among the person's spaces is asked for nothing (the server would only answer 404).
  const named = search.get("space");
  let spaces: SpaceData[];
  let space: SpaceData | null = null;
  let everything: Awaited<ReturnType<typeof ask>>;
  if (named === null) {
    [spaces, everything] = await Promise.all([getSpaces().catch((): SpaceData[] => []), ask(null)]);
  } else {
    spaces = await getSpaces();
    space = spaces.find((s) => s.id === named) ?? null;
    if (space === null) {
      return { q, pages: [], folders: [], place: null, placeMissing: false, refused: false, landing: null, shared: [], onShared: false, sharing: null, spaces, space: null, spaceMissing: true };
    }
    everything = await ask(space.id);
  }
  const id = space?.id ?? null;
  const [listed, folders, landing, shared] = everything;
  // Where the person is is in the address, so reload, Back and a pasted address work. A folder that is not theirs is no folder.
  const asked = search.get("folder");
  const place = asked !== null && folders.some((f) => f.id === asked) ? asked : null;
  // The access list is read only for a published page among the person's own, and only when the address asks for it. It never holds an invite link.
  const wanted = search.get("sharing");
  const target = wanted === null || !canIn(space).share ? undefined : listed.pages.find((p) => p.id === wanted && p.state === "published");
  const access = target === undefined ? null : await getAccess(target.id);
  const sharing = target !== undefined && access !== null ? { pageId: target.id, access } : null;
  return { q, ...listed, folders, place, placeMissing: asked !== null && place === null, landing, shared, onShared: id === null && search.get("tab") === "shared", sharing, spaces, space, spaceMissing: false };
}

/** What the screen says after a change: fixed words, chosen by a fixed key, never the server's text. */
const FAILED: Record<string, string> = {
  conflict: "Nothing was changed: the page is not as the list showed it (it may be private now). Reload the list.",
  taken_down_by_founder: "This page was removed by Spectral Plane, so only they can restore it.",
  not_found: "Nothing was changed: that page is not among yours.",
};
export interface Outcome {
  ok: boolean;
  message: string;
}

export async function action({ request }: ActionFunctionArgs): Promise<Outcome> {
  const form = await request.formData();
  const csrf = String(form.get("csrf") ?? "");
  if (form.get("intent") === "dismiss") return await dismiss(csrf, String(form.get("provider") ?? ""));
  const artifactId = String(form.get("artifactId") ?? "");
  const intent = form.get("intent");
  // The space the change is in; left out, the personal space (never sent empty).
  const space = form.get("space") === null || form.get("space") === "" ? null : String(form.get("space"));
  if (intent === "remove-person" || intent === "revoke-invite") return await sharingChange(intent, csrf, artifactId, form);
  if (form.get("intent") === "visibility") {
    const to = form.get("visibility") === "public" ? "public" : "restricted";
    // Only the ticked box of "Make public…" says anything about visitors: a switch to private clears it, whatever the form says.
    const visitors = to === "public" && form.get("visitors") === "yes";
    const switched = await setVisibility(csrf, artifactId, to, to === "public" ? visitors : undefined, space);
    if (switched.ok) {
      if (to !== "public") return { ok: true, message: "The page is private. Its link now answers as an unknown link." };
      return { ok: true, message: visitors ? "The page is public. Anyone with its link can see it and change what it saves." : "The page is public. Anyone with its link can see it." };
    }
    return { ok: false, message: FAILED[switched.code] ?? "Nothing was changed. Please try again." };
  }
  if (form.get("intent") === "visitors") {
    const allow = form.get("allow") === "yes";
    const set = await setVisitorsCanChange(csrf, artifactId, allow, space);
    if (set.ok) return { ok: true, message: allow ? "Anyone with the page's link can now change what it saves." : "The page is view only again: visitors with its link can no longer change what it saves." };
    return { ok: false, message: FAILED[set.code] ?? "Nothing was changed. Please try again." };
  }
  const archiving = form.get("intent") === "archive";
  const done = archiving ? await archivePage(csrf, artifactId, space) : await restorePage(csrf, artifactId, Number(form.get("putBackId")), space);
  if (done.ok) {
    return { ok: true, message: archiving ? "The page is archived. Its link now answers as an unknown link." : "The page is restored. Its link works again." };
  }
  return { ok: false, message: FAILED[done.code] ?? "Nothing was changed. Please try again." };
}

function EmptyMark({ published }: { published: boolean }) {
  return (
    <>
      <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground arcade:hidden">
        {published ? <BotIcon className="size-5" aria-hidden="true" /> : <ArchiveIcon className="size-5" aria-hidden="true" />}
      </div>
      <div className="relative hidden px-10 py-2 arcade:block">
        <Star className="absolute top-0 left-1 size-3" />
        <Star className="absolute right-2 bottom-1 size-4" />
        <Star className="absolute top-3 right-0 size-2" />
        <Planet className="h-14 w-auto" />
      </div>
    </>
  );
}

function NoMatch({ q, to }: { q: string; to: string }) {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
          <SearchXIcon className="size-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-medium">No pages match your search</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">Nothing here has every word of “{q}” in its title.</p>
        </div>
        <Button asChild size="sm" variant="outline" className="max-md:h-10">
          <Link to={to}><XIcon />Clear search</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function Empty({ published, shared }: { published: boolean; shared: boolean }) {
  const session = useRouteLoaderData("root") as SessionData;
  const [making, setMaking] = useState(false);
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <EmptyMark published={published} />
        <div>
          <p className="font-medium">{published ? (shared ? "No pages in this space yet" : "No pages yet") : "Nothing archived"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {published ? (shared ? "Pages kept in this space show up here." : "Connect an agent and ask it to publish your first page. It will show up here with a preview.") : "Pages you archive wait here. You can restore them any time."}
          </p>
        </div>
        {published && !shared && (
          <Button type="button" size="sm" className="max-md:h-10" onClick={() => setMaking(true)}>
            <KeyRoundIcon />Make a key
          </Button>
        )}
        {making && <MakeKeyDialog csrf={session.csrf} onMade={() => undefined} onClose={() => setMaking(false)} />}
      </CardContent>
    </Card>
  );
}

/** Where a drop counts: the pointer's own place when there is a pointer, else (a keyboard) where the picked-up card overlaps. */
const detect: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args));

const draggedKey = (id: string | number) => String(id);

/** Why a page in a bulk action was not changed, in plain words, by the one-page action's own refusal code. */
const WHY: Record<string, string> = {
  conflict: "it is no longer as the list showed it",
  taken_down_by_founder: "it was removed by Spectral Plane",
  not_found: "it is not among your pages",
  unavailable: "it could not be reached just now",
};

/** The most pages one bulk request may name (the core's BULK_PAGES_MAX): a longer selection is sent in several requests, one after the other. */
const BULK_MAX = 50;

const MOVE_REFUSED = "Nothing was moved. Please try again.";

type Dialog =
  | { kind: "new" }
  | { kind: "rename"; folder: FolderData }
  | { kind: "delete"; folder: FolderData }
  | { kind: "move"; keys: string[]; label: string; from: string | null }
  | { kind: "space"; pages: PageData[] }
  | { kind: "name"; page: PageData };

/** One step of the path above the folders: a link that also takes a drop, so a card can go up without a dialog. */
function Crumb({ id, space, name, blocked, first, current = false }: { id: string | null; space: string | null; name: string; blocked: boolean; first: boolean; current?: boolean }) {
  const drop = useDroppable({ id: `into:${id ?? "top"}`, disabled: blocked, data: { label: id === null ? "Home" : `the folder ${name}` } });
  return (
    <li className="flex min-w-0 items-center gap-0.5">
      {!first && <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />}
      <span ref={drop.setNodeRef} className={cn("min-w-0 rounded-md", drop.isOver && "bg-accent ring-2 ring-primary")}>
        {current ? (
          <span aria-current="page" className="inline-block max-w-full px-2 py-1.5 font-medium [overflow-wrap:anywhere] max-md:py-2.5">{name}</span>
        ) : (
          <Link to={pagesAddress(space, { folder: id })} className="inline-block max-w-full rounded-md px-2 [overflow-wrap:anywhere] py-1.5 text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:py-2.5">
            {name}
          </Link>
        )}
      </span>
    </li>
  );
}

/** The pin write that was asked for last. */
let lastPinWrite: Promise<unknown> = Promise.resolve();
/** T-0253: the server dates a pin when its write arrives, and writes sent together can arrive in any order, so each one is sent after the one before is answered (or has failed). */
function inClickOrder<T>(write: () => Promise<T>): Promise<T> {
  const next = lastPinWrite.then(write, write);
  lastPinWrite = next;
  return next;
}

export function Component() {
  const data = useLoaderData() as Listed;
  // T-0193: the pins still being saved (or saved, but not yet in the list) live here, above the Screen that is keyed by place and search, so that opening
  // a folder or searching does not forget them. The entries are dropped once the list itself says what they say (set while rendering, as React allows),
  // and all together: one dropped alone would take the server's later time and jump ahead of a pin made after it that is still being saved (T-0253).
  const [chosen, setChosen] = useState<ReadonlyMap<string, Choice>>(new Map());
  const listed = [...chosen].filter(([id]) => data.pages.some((p) => p.id === id));
  const agreed = listed.every(([id, c]) => c.saved && data.pages.some((p) => p.id === id && (p.pinnedAt !== null) === (c.at !== null))) ? listed : [];
  if (agreed.length > 0) {
    setChosen((now) => {
      const next = new Map(now);
      for (const [id, c] of agreed) if (next.get(id) === c) next.delete(id);
      return next;
    });
  }
  // Selecting is reset by the key when the place or the search changes, never by an effect.
  if (data.spaceMissing) return <SpaceMissing data={data} />;
  return <Screen key={`${data.space?.id ?? "personal"}|${data.place ?? "top"}|${data.q ?? ""}`} data={data} chosen={chosen} setChosen={setChosen} />;
}

/** The address names a space that is not among the person's (or does not exist): the app's not-found state, with the picker and the way back to Personal. */
function SpaceMissing({ data }: { data: Listed }) {
  const session = useRouteLoaderData("root") as SessionData;
  return (
    <>
      <div className="sky relative mb-6 flex h-9 items-center justify-between gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Pages</h1>
        <SpacePicker spaces={data.spaces} current={null} csrf={session.csrf} />
      </div>
      <Card className="border-dashed bg-transparent shadow-none">
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
            <SearchXIcon className="size-5" aria-hidden="true" />
          </div>
          <div>
            <p className="font-medium">That space is not among yours</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">It does not exist, or you are not in it.</p>
          </div>
          <Button asChild size="sm" className="max-md:h-10">
            <Link to="/pages">Back to Personal</Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

/** A pin or unpin the person made: when (null: unpinned), and whether the server has answered yes. It is applied on top of the list until the list agrees. */
interface Choice {
  at: string | null;
  saved: boolean;
}

function Screen({ data, chosen, setChosen }: { data: Listed; chosen: ReadonlyMap<string, Choice>; setChosen: Dispatch<SetStateAction<ReadonlyMap<string, Choice>>> }) {
  const { folders, place, placeMissing, q, refused, landing, shared, onShared, sharing, spaces, space } = data;
  const spaceId = space?.id ?? null;
  const can = canIn(space, spaces);
  const moveTo = moveTargets(spaces, spaceId);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const revalidator = useRevalidator();
  const [confirming, setConfirming] = useState<PageData | null>(null);
  const [switching, setSwitching] = useState<PageData | null>(null);
  const [allowing, setAllowing] = useState<PageData | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dragging, setDragging] = useState<string[] | null>(null);
  const [own, setOwn] = useState<{ ok: boolean; text: string; to?: { address: string; label: string } } | null>(null);
  // Published and Archived are this screen's own state, as they always were; the Shared with me tab is in the address (`?tab=shared`), so that a reload stays on it.
  const [local, setLocal] = useState("published");
  const tab = onShared ? "shared" : local;
  const choose = (value: string) => {
    const address = (shown: boolean) => {
      return pagesAddress(spaceId, { tab: shown ? "shared" : null, q });
    };
    if (value === "shared") void navigate(address(true));
    else {
      setLocal(value);
      if (onShared) void navigate(address(false));
    }
  };
  const [bulk, setBulk] = useState<{ kind: BulkKind; pages: PageData[] } | null>(null);
  const [working, setWorking] = useState(false);
  const [showing, setShowing] = useState<"fetcher" | "own">("fetcher");
  const busy = fetcher.state !== "idle";
  // Sharing is in the address (`?sharing=<id>`), so the list stays where it is behind the dialog; closing takes out only that parameter.
  const openSharing = (page: PageData) => {
    const next = new URLSearchParams(params);
    next.set("sharing", page.id);
    void navigate({ search: `?${next}` }, { preventScrollReset: true });
  };
  const closeSharing = () => {
    const next = new URLSearchParams(params);
    next.delete("sharing");
    void navigate({ search: next.size === 0 ? "" : `?${next}` }, { replace: true, preventScrollReset: true });
  };
  const sharingPage = sharing === null ? undefined : data.pages.find((p) => p.id === sharing.pageId);
  // Every action has a number, given as it starts. A success that comes later (after an answer, or after the list is read) is drawn
  // only if no newer action has started since, so it never replaces the newer one's words. A refusal or a partial failure is always
  // drawn, however late: the person must hear what was not done (T-0261).
  const actions = useRef(0);
  const send = (fields: Record<string, string>) => {
    actions.current += 1;
    setShowing("fetcher");
    void fetcher.submit({ csrf: session.csrf, ...fields, ...(spaceId === null ? {} : { space: spaceId }) }, { method: "post" });
  };
  // In a transition, as the router draws a list it has read: words said right after a read are then drawn with that list, not one frame before it (T-0261).
  const begin = () => {
    const mine = ++actions.current;
    return (ok: boolean, text: string, to?: { address: string; label: string }) => {
      if (ok && mine !== actions.current) return;
      startTransition(() => {
        setOwn({ ok, text, ...(to === undefined ? {} : { to })});
        setShowing("own");
      });
    };
  };
  /** An action whose words are known at once (Copy link). */
  const say = (ok: boolean, text: string) => begin()(ok, text);

  const pages = data.pages.map((p) => (chosen.has(p.id) ? { ...p, pinnedAt: chosen.get(p.id)?.at ?? null } : p));
  const searching = q !== null && q !== "";
  // Where the person is: a search looks at every folder, otherwise one place, with its folders first.
  const here = searching ? pages : pages.filter((p) => p.folderId === place);
  const folderCards = searching ? [] : folders.filter((f) => f.parentId === place);
  const published = here.filter((p) => p.state === "published");
  const archived = here.filter((p) => p.state !== "published");
  const path = pathTo(folders, place);
  // The Pinned strip: every published page the person pinned, most recently pinned first, whatever folder is open (not in a search).
  const pinned = searching ? [] : pages.filter((p) => p.state === "published" && p.pinnedAt !== null).sort((x, y) => (y.pinnedAt ?? "").localeCompare(x.pinnedAt ?? "") || x.id.localeCompare(y.id));

  // What is ticked, and only what is still on the screen.
  const onScreen = new Set([...here.map((p) => itemKey("page", p.id)), ...folderCards.map((f) => itemKey("folder", f.id))]);
  const ticked = onShared ? [] : [...selected].filter((key) => onScreen.has(key));
  const tick = (key: string, checked: boolean) =>
    setSelected((now) => {
      const next = new Set(now);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  /** What a drag of this card moves: all that are ticked if it is one of them, else only it. */
  const movedBy = (key: string) => (ticked.includes(key) ? ticked : [key]);
  const labelOf = (keys: string[]) => {
    const first = keys[0] ?? "";
    const id = first.slice(first.indexOf(":") + 1);
    const name = first.startsWith("page:") ? pages.find((p) => p.id === id)?.title : folders.find((f) => f.id === id)?.name;
    const one = `${first.startsWith("page:") ? "the page" : "the folder"} ${name ?? ""}`.trim();
    return keys.length > 1 ? `${keys.length} items` : one;
  };

  async function pin(page: PageData, pinning: boolean) {
    const sayLater = begin();
    // A pin shows at once, on top of whatever the list says, and stays until the list agrees (also across a folder or a search).
    const mine: Choice = { at: pinning ? new Date().toISOString() : null, saved: false };
    setChosen((now) => new Map(now).set(page.id, mine));
    // A request that fails at the network is a write that did not happen: it is taken back with the words a refused one gets.
    const done = await inClickOrder(() => setPinned(session.csrf, page.id, pinning, spaceId)).catch(() => ({ ok: false as const, code: "failed" }));
    if (done.ok) {
      setChosen((now) => (now.get(page.id) === mine ? new Map(now).set(page.id, { ...mine, saved: true }) : now));
      sayLater(true, pinning ? `Pinned “${page.title}”.` : `Unpinned “${page.title}”.`);
      await revalidator.revalidate();
      return;
    }
    // Back to what the list says, and say so.
    setChosen((now) => {
      if (now.get(page.id) !== mine) return now;
      const next = new Map(now);
      next.delete(page.id);
      return next;
    });
    sayLater(false, FAILED[done.code] ?? "Nothing was changed. Please try again.");
  }

  // The bulk actions are for the ticked pages of the open tab (ticked folders and the other tab's pages are left out of them), and each is offered only where it would change something.
  const inTab = pages.filter((p) => ticked.includes(itemKey("page", p.id)) && (tab === "published" ? p.state === "published" : p.state !== "published"));
  const toPublic = inTab.filter((p) => p.state === "published" && p.visibility === "restricted");
  const toPrivate = inTab.filter((p) => p.state === "published" && p.visibility === "public");
  const toPin = inTab.filter((p) => p.pinnedAt === null);
  const toUnpin = inTab.filter((p) => p.pinnedAt !== null);
  const toRestore = inTab.filter((p) => p.state === "archived" && p.putBackId !== null);
  const toMoveSpace = tab === "published" ? inTab.filter((p) => p.state === "published") : [];

  /** The selection goes in requests of at most BULK_MAX pages, one after the other (a selection of 50 or fewer is one request); the server does each page by the one-page action's own rules and answers for each, and the answers are read as one. */
  async function runBulk(kind: BulkAction, list: PageData[]) {
    const sayLater = begin();
    setWorking(true);
    const failed = new Map<string, string>();
    const done = new Set<string>();
    for (let from = 0; from < list.length; from += BULK_MAX) {
      const part = list.slice(from, from + BULK_MAX);
      const answer = await bulkPages(session.csrf, kind, part, spaceId);
      // A request that failed as a whole leaves only its own pages unchanged; the pages of earlier requests stay done.
      for (const p of part) {
        const code = answer.ok ? answer.failed.get(p.id) : answer.code;
        if (code === undefined) done.add(p.id);
        else failed.set(p.id, WHY[code] ?? "something went wrong");
      }
    }
    // The list is read again before the bar is freed, so the cards never show the old state next to the notice.
    if (done.size > 0) await revalidator.revalidate();
    // The list just read says how these are now: what the pin buttons remembered of them would hide it (T-0253).
    if (kind === "pin" || kind === "unpin") setChosen((now) => new Map([...now].filter(([id]) => !done.has(id))));
    setWorking(false);
    // What was done leaves the selection; what failed stays ticked, and so does anything else that was ticked.
    setSelected((now) => (failed.size === 0 ? new Set() : new Set([...now].filter((key) => !(key.startsWith("page:") && done.has(key.slice(5)))))));
    const n = (count: number) => (count === 1 ? "1 page" : `${count} pages`);
    const past = { public: "made public", private: "made private", archive: "archived", restore: "restored", pin: "pinned", unpin: "unpinned" }[kind];
    if (failed.size === 0) {
      sayLater(true, `${n(done.size)} ${past}.${kind === "archive" ? " Their links now answer as unknown links." : kind === "restore" ? " Their links work again." : ""}`);
    } else {
      const reasons = [...new Set(failed.values())].join("; ");
      sayLater(false, `${done.size} of ${list.length} pages ${past}. ${failed.size === 1 ? "1 page was" : `${failed.size} pages were`} not changed because ${reasons}. ${failed.size === 1 ? "It stays" : "They stay"} ticked.`);
    }
  }

  /**
   * The pages go in requests of at most BULK_MAX, one after the other; the server judges each page and answers for each. What it refused comes back in its own words, page by page;
   * what moved leaves the list (the router reads it again) and the notice names where it went, with a link to it.
   */
  async function moveToSpace(list: PageData[], to: string | null): Promise<NotMoved[]> {
    const sayLater = begin();
    const left: NotMoved[] = [];
    const done = new Set<string>();
    for (let from = 0; from < list.length; from += BULK_MAX) {
      const part = list.slice(from, from + BULK_MAX);
      const answer = await movePagesToSpace(session.csrf, part.map((p) => p.id), to);
      for (const p of part) {
        const result = answer.ok ? answer.results.get(p.id) : undefined;
        if (result?.ok === true) done.add(p.id);
        else left.push({ title: p.title, message: (answer.ok ? (result?.ok === false ? result.message : null) : answer.message) ?? MOVE_REFUSED });
      }
    }
    if (done.size > 0) {
      const name = to === null ? "Personal" : (spaces.find((s) => s.id === to)?.name ?? "the space");
      const what = done.size === 1 ? `“${list.find((p) => done.has(p.id))?.title ?? ""}”` : `${done.size} pages`;
      setSelected((now) => new Set([...now].filter((key) => !(key.startsWith("page:") && done.has(key.slice(5))))));
      await revalidator.revalidate();
      sayLater(true, `Moved ${what} to ${name}.`, { address: pagesAddress(to), label: `Open ${name}` });
    }
    return left;
  }

  async function move(keys: string[], to: string | null, sayLater = begin()): Promise<Change> {
    if (keys.length > MOVE_MAX) return { ok: false, code: "invalid_request", message: `Move at most ${MOVE_MAX} items at once.` };
    const done = await moveItems(session.csrf, to, idsOf(keys, "page"), idsOf(keys, "folder"), spaceId);
    if (done.ok) {
      setSelected(new Set());
      // The words are built from the list as it was (a moved item's name), and said once the list is read again.
      const words = `Moved ${labelOf(keys)} to ${pathLabel(folders, to)}.`;
      await revalidator.revalidate();
      sayLater(true, words);
    }
    return done;
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    // A finger that stays still for a moment picks a card up; one that moves first is scrolling.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: folderKeyboardCoordinates }),
  );
  const words: Announcements = {
    onDragStart: ({ active }) => `Picked up ${labelOf(movedBy(draggedKey(active.id)))}. Use the arrow keys to choose a folder, the space bar to drop it there, or escape to put it back.`,
    onDragOver: ({ active, over }) => (over ? `${labelOf(movedBy(draggedKey(active.id)))} is over ${String(over.data.current?.label ?? "a folder")}.` : `${labelOf(movedBy(draggedKey(active.id)))} is not over a folder.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${labelOf(movedBy(draggedKey(active.id)))} on ${String(over.data.current?.label ?? "a folder")}.` : `${labelOf(movedBy(draggedKey(active.id)))} was put back where it was.`),
    onDragCancel: ({ active }) => `Moving ${labelOf(movedBy(draggedKey(active.id)))} was cancelled. It is back where it was.`,
  };
  const onDragStart = (event: DragStartEvent) => setDragging(movedBy(draggedKey(event.active.id)));
  async function onDragEnd(event: DragEndEvent) {
    const moving = dragging;
    setDragging(null);
    const over = event.over === null ? null : String(event.over.id);
    if (moving === null || over === null || !over.startsWith("into:")) return;
    const sayLater = begin();
    const done = await move(moving, over === "into:top" ? null : over.slice("into:".length), sayLater);
    // The card was never moved on the screen, so a refused drop leaves it where it was: the words say why.
    if (!done.ok) sayLater(false, refusedWords(done, MOVE_REFUSED));
  }

  // Nothing may be dropped on a folder that is being moved, or on one inside it.
  const draggedFolders = dragging === null ? [] : idsOf(dragging, "folder");
  const blocked = (id: string) => draggedFolders.some((moved) => isWithin(folders, id, moved));

  const grid = (list: PageData[], isPublished: boolean) =>
    list.length === 0 ? (
      refused ? null : searching ? <NoMatch q={q} to={pagesAddress(spaceId, { folder: place })} /> : folderCards.length > 0 ? <p className="text-sm text-muted-foreground">{isPublished ? "No published pages here." : "No archived pages here."}</p> : place !== null ? <EmptyFolder /> : <Empty published={isPublished} shared={space !== null} />
    ) : (
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((page) => (
          <PageCard
            key={page.id}
            page={page}
            busy={busy}
            can={can}
            selected={ticked.includes(itemKey("page", page.id))}
            where={searching ? { label: pathLabel(folders, page.folderId), to: pagesAddress(spaceId, { folder: page.folderId }) } : null}
            onSelect={(p, checked) => tick(itemKey("page", p.id), checked)}
            onShare={openSharing}
            onMove={(p) => setDialog({ kind: "move", keys: [itemKey("page", p.id)], label: `“${p.title}”`, from: p.folderId })}
            onMoveSpace={(p) => setDialog({ kind: "space", pages: [p] })}
            onArchive={setConfirming}
            onSwitch={setSwitching}
            onVisitors={(p) => (p.visitorsCanChange ? send({ intent: "visitors", artifactId: p.id, allow: "no" }) : setAllowing(p))}
            onPin={(p, pinning) => void pin(p, pinning)}
            onCopyLink={(p) => copyLink(p, say)}
            onName={(p) => setDialog({ kind: "name", page: p })}
            say={say}
            onRestore={(p) => send({ intent: "restore", artifactId: p.id, putBackId: String(p.putBackId) })}
          />
        ))}
      </div>
    );

  // The fetcher's words wait while the list is read again after its change, so that they and the cards are drawn together (T-0261). Words said by `say` after a change are said after the list is read; a pin's card shows its new state at once, so its words need not wait.
  const shownWords: { ok: boolean; text: string; to?: { address: string; label: string } } | null = showing === "own" ? own : fetcher.data && fetcher.state !== "loading" ? { ok: fetcher.data.ok, text: fetcher.data.message } : null;

  return (
    <DndContext
      id="pages"
      sensors={sensors}
      collisionDetection={detect}
      accessibility={{
        announcements: words,
        screenReaderInstructions: { draggable: "To move this, press the space bar. Then use the arrow keys to choose a folder, press the space bar to drop it there, or escape to put it back." },
      }}
      onDragStart={onDragStart}
      onDragEnd={(event) => void onDragEnd(event)}
      onDragCancel={() => setDragging(null)}
    >
      <Tabs value={tab} onValueChange={choose}>
        <div className="sky relative mb-6">
          <div>
            {/* The picker sits on the heading's own line, which keeps its height, so the rows below stay where the loading shapes drew them. */}
            <div className="flex h-9 items-center justify-between gap-3">
              <h1 className="font-heading text-3xl font-bold tracking-tight">Pages</h1>
              <SpacePicker spaces={spaces} current={spaceId} csrf={session.csrf} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{space === null ? "Everything your agents have published as you." : "The pages kept in this space."}</p>
          </div>
        </div>

        <div className="mb-4 empty:hidden">
          <Notices landing={landing} csrf={session.csrf} busy={busy} onDismiss={(provider) => send({ intent: "dismiss", provider })} />
        </div>

        {/* The search: a plain GET form to the same screen, so the text is in the address and the loader asks the server. */}
        <Form method="get" role="search" className="mb-4 flex max-w-xl gap-2">
          <label htmlFor="search" className="sr-only">Search your pages by title</label>
          {/* Reset by the key when the address changes (Back, Clear), never by an effect. */}
          <div className="relative flex-1" key={q ?? ""}>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="search" name="q" type="search" defaultValue={q ?? ""} placeholder="Search by title" autoComplete="off" className="pl-9 max-md:h-10" />
          </div>
          {/* A search from inside a folder keeps the folder in the address, so Clear comes back to it. */}
          {place !== null && !onShared && <input type="hidden" name="folder" value={place} />}
          {onShared && <input type="hidden" name="tab" value="shared" />}
          {spaceId !== null && <input type="hidden" name="space" value={spaceId} />}
          <Button type="submit" variant="outline" className="max-md:h-10">Search</Button>
          {searching && (
            <Button asChild variant="ghost" className="max-md:h-10">
              <Link to={onShared ? pagesAddress(null, { tab: "shared" }) : pagesAddress(spaceId, { folder: place })}><XIcon />Clear</Link>
            </Button>
          )}
        </Form>
        {refused && <p role="alert" className="mb-4 rounded-md border border-destructive px-4 py-2.5 text-sm text-destructive">Search for 1 to 100 characters of text. Nothing was searched.</p>}
        {placeMissing && (
          <p role="alert" className="mb-4 rounded-md border border-destructive px-4 py-2.5 text-sm text-destructive">
            That folder is not among yours. <Link to={pagesAddress(spaceId)} className="underline">Back to Pages</Link>
          </p>
        )}

        {searching && !onShared && <p className="mb-4 text-sm text-muted-foreground">Searching every folder.</p>}
        <div className={`flex flex-wrap items-center justify-between gap-3 ${!searching ? "mb-3" : "mb-6"}`}>
          <TabsList className="max-md:group-data-[orientation=horizontal]/tabs:h-12">
            <TabsTrigger value="published">Published <span className="ml-1 text-muted-foreground">{published.length}</span></TabsTrigger>
            {can.archive && <TabsTrigger value="archived">Archived <span className="ml-1 text-muted-foreground">{archived.length}</span></TabsTrigger>}
            {/* Only for a person who has pages shared with them (or whose address names the tab): everyone else sees the two tabs as before. */}
            {(shared.length > 0 || onShared) && <TabsTrigger value="shared">Shared with me <span className="ml-1 text-muted-foreground">{shared.length}</span></TabsTrigger>}
          </TabsList>
          {!searching && !onShared && (can.file || (can.template && space !== null)) && (
            <div className="flex flex-wrap items-center gap-2">
              {can.template && space !== null && (
                <Button asChild variant="outline" className="max-md:h-10">
                  <Link to={`/browse?${new URLSearchParams({ space: space.id })}`}><LayoutTemplateIcon />New page from a template</Link>
                </Button>
              )}
              {can.file && (
                <Button variant="outline" className="max-md:h-10" onClick={() => setDialog({ kind: "new" })}>
                  <FolderPlusIcon />New folder
                </Button>
              )}
            </div>
          )}
        </div>

        {!searching && !onShared && (
          <nav aria-label="Folder path" className="mb-4">
            <ol className="flex flex-wrap items-center gap-0.5 text-sm">
              <Crumb id={null} space={spaceId} name="Home" blocked={place === null} first current={place === null} />
              {path.map((folder, index) =>
                index === path.length - 1 ? (
                  <li key={folder.id} className="flex min-w-0 items-center gap-0.5">
                    <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                    <span aria-current="page" className="min-w-0 px-2 py-1.5 font-medium [overflow-wrap:anywhere]">{folder.name}</span>
                  </li>
                ) : (
                  <Crumb key={folder.id} id={folder.id} space={spaceId} name={folder.name} blocked={blocked(folder.id)} first={false} />
                ),
              )}
            </ol>
          </nav>
        )}

        {shownWords && (
          <p role={shownWords.ok ? "status" : "alert"} className={`mb-4 rounded-md border px-4 py-2.5 text-sm [overflow-wrap:anywhere] ${shownWords.ok ? "bg-muted/50" : "border-destructive text-destructive"}`}>
            {shownWords.text}
            {shownWords.to !== undefined && <> <Link to={shownWords.to.address} className="underline underline-offset-2">{shownWords.to.label}</Link></>}
          </p>
        )}

        {pinned.length > 0 && !onShared && (
          <TabsContent value="published">
            <PinnedStrip
              pages={pinned}
              whereOf={(p) => (p.folderId === null ? null : { label: pathLabel(folders, p.folderId), to: pagesAddress(spaceId, { folder: p.folderId }) })}
              onPin={(p, pinning) => void pin(p, pinning)}
            />
          </TabsContent>
        )}

        {folderCards.length > 0 && !onShared && (
          <section aria-label="Folders" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {folderCards.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                to={pagesAddress(spaceId, { folder: folder.id })}
                can={can.file}
                selected={ticked.includes(itemKey("folder", folder.id))}
                blocked={blocked(folder.id)}
                onSelect={(f, checked) => tick(itemKey("folder", f.id), checked)}
                onRename={(f) => setDialog({ kind: "rename", folder: f })}
                onMove={(f) => setDialog({ kind: "move", keys: [itemKey("folder", f.id)], label: `the folder “${f.name}”`, from: f.parentId })}
                onDelete={(f) => setDialog({ kind: "delete", folder: f })}
              />
            ))}
          </section>
        )}

        <TabsContent value="published">{grid(published, true)}</TabsContent>
        <TabsContent value="archived">{grid(archived, false)}</TabsContent>
        <TabsContent value="shared">
          {shared.length === 0 ? (
            refused ? null : searching ? <NoMatch q={q} to={pagesAddress(null, { tab: "shared" })} /> : <EmptyShared />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shared.map((page) => <SharedCard key={page.artifactId} page={page} />)}
            </div>
          )}
        </TabsContent>

        {ticked.length > 0 && (
          <BulkBar
            selected={ticked.length}
            onClear={() => setSelected(new Set())}
            input={{
              tab: tab === "archived" ? "archived" : "published",
              working,
              can,
              counts: { toPublic: toPublic.length, toPrivate: toPrivate.length, inTab: inTab.length, toPin: toPin.length, toUnpin: toUnpin.length, toRestore: toRestore.length, toMoveSpace: toMoveSpace.length },
              onMove: () => setDialog({ kind: "move", keys: ticked, label: ticked.length === 1 ? labelOf(ticked) : `${ticked.length} items`, from: place }),
              onMoveSpace: () => setDialog({ kind: "space", pages: toMoveSpace }),
              onPublic: () => setBulk({ kind: "public", pages: toPublic }),
              onPrivate: () => void runBulk("private", toPrivate),
              onArchive: () => setBulk({ kind: "archive", pages: inTab }),
              onRestore: () => void runBulk("restore", toRestore),
              onPin: () => void runBulk("pin", toPin),
              onUnpin: () => void runBulk("unpin", toUnpin),
            }}
          />
        )}

        <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive this page?</AlertDialogTitle>
              <AlertDialogDescription>
                “{confirming?.title}” stops being visible at its link right away. Nothing is deleted: you can restore it from the Archived tab.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => confirming && send({ intent: "archive", artifactId: confirming.id })}>
                Archive
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <BulkDialog
          kind={bulk?.kind ?? "public"}
          pages={bulk?.pages ?? null}
          onClose={() => setBulk(null)}
          onConfirm={() => {
            if (bulk) void runBulk(bulk.kind, bulk.pages);
          }}
        />

        <VisibilityDialog page={switching} onClose={() => setSwitching(null)} onConfirm={(p, to, visitors) => send({ intent: "visibility", artifactId: p.id, visibility: to, ...(visitors ? { visitors: "yes" } : {}) })} />
        {sharingPage !== undefined && <SharingDialog page={sharingPage} access={sharing?.access ?? null} csrf={session.csrf} onClose={closeSharing} />}
        <VisitorsDialog page={allowing} onClose={() => setAllowing(null)} onConfirm={(p) => send({ intent: "visitors", artifactId: p.id, allow: "yes" })} />

        {dialog?.kind === "new" && (
          <NameDialog
            title="New folder"
            description={place === null ? "It is made in Home." : `It is made inside “${pathLabel(folders, place)}”.`}
            initial=""
            action="Create folder"
            run={async (name) => {
              const sayLater = begin();
              const done = await makeFolder(session.csrf, name, place, spaceId);
              if (done.ok) {
                await revalidator.revalidate();
                sayLater(true, "The folder is made.");
              }
              return done;
            }}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "rename" && (
          <NameDialog
            title="Rename folder"
            description="Pages in it stay where they are."
            initial={dialog.folder.name}
            action="Save name"
            run={async (name) => {
              const sayLater = begin();
              const done = await renameFolder(session.csrf, dialog.folder.id, name, spaceId);
              if (done.ok) {
                await revalidator.revalidate();
                sayLater(true, "The folder is renamed.");
              }
              return done;
            }}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "delete" && (
          <DeleteFolderDialog
            folder={dialog.folder}
            folders={folders}
            run={async () => {
              const sayLater = begin();
              const done = await deleteFolder(session.csrf, dialog.folder.id, spaceId);
              if (done.ok) {
                await revalidator.revalidate();
                sayLater(true, `The folder is deleted. What was in it is now in ${pathLabel(folders, dialog.folder.parentId)}.`);
              }
              return done;
            }}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "space" && <SpaceMoveDialog pages={dialog.pages} targets={moveTo} run={(to) => moveToSpace(dialog.pages, to)} onClose={() => setDialog(null)} />}
        {dialog?.kind === "name" && (
          <ShortNameDialog
            page={dialog.page}
            csrf={session.csrf}
            space={spaceId}
            start={() => {
              const sayLater = begin();
              return async (name) => {
                await revalidator.revalidate();
                sayLater(true, name === null ? "The short name is removed." : "The short name is saved.");
              };
            }}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "move" && (
          <MoveDialog label={dialog.label} folders={folders} folderIds={idsOf(dialog.keys, "folder")} from={dialog.from} run={(to) => move(dialog.keys, to)} onClose={() => setDialog(null)} />
        )}
      </Tabs>

      <DragOverlay modifiers={[keepInWindow]} style={{ width: "max-content", height: "auto" }}>
        {dragging === null ? null : (
          <div className="w-max max-w-[80vw] truncate rounded-md border bg-card px-3 py-2 text-sm font-medium shadow-lg">{labelOf(dragging)}</div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/**
 * One page shared with the person (T-0169): its title, whose page it is and the role, and nothing else. The whole card is the title's link to the page's view; a
 * grant is not a place in the person's own space, so there is no tick, folder, pin, archive or visibility control. Names are people's own text, drawn as text.
 */
function SharedCard({ page }: { page: SharedPageData }) {
  return (
    <Card data-shared-card={page.artifactId} className="relative min-w-0 gap-0 p-4 focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
      <h3 className="truncate font-heading text-sm leading-snug font-medium">
        <Link to={`/pages/${page.artifactId}`} className="outline-none after:absolute after:inset-0 after:z-0 after:content-['']">{page.title}</Link>
      </h3>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span data-owner="">{page.owner.name ? `${page.owner.name}’s page` : "Shared with you"}</span>
        <Badge variant="outline" data-role={page.role}>{page.role === "edit" ? "Can edit" : "Can view"}</Badge>
      </div>
    </Card>
  );
}

function EmptyShared() {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="font-medium">Nothing is shared with you</p>
        <p className="max-w-sm text-sm text-muted-foreground">Pages other people invite you to appear here.</p>
      </CardContent>
    </Card>
  );
}

function EmptyFolder() {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
          <FolderPlusIcon className="size-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-medium">This folder is empty</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">Drag pages here, or choose “Move to…” on a page or tick several.</p>
        </div>
      </CardContent>
    </Card>
  );
}
