import { useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ArchiveIcon, ArchiveRestoreIcon, ArrowRightLeftIcon, FolderIcon, LinkIcon, GlobeIcon, ImageOffIcon, LockIcon, TagIcon, MessageSquareIcon, MoreHorizontalIcon, PencilIcon, PencilOffIcon, PinIcon, PinOffIcon, UsersIcon } from "lucide-react";
import { Link } from "react-router";
import { DragHandle, Tick } from "@/components/drag-handle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { PageData } from "@/lib/api";
import type { Can } from "@/lib/spaces";
import { when } from "@/lib/when";
import { cn } from "@/lib/utils";
import { Planet, Star } from "./planet";
import { ShortAddress } from "./short-name";
import { switchLabel, VisibilityBadge, visitorsLabel } from "./visibility";

/** The picture area while there is no picture (T-0107, T-0110): the same words in both themes, a planet with stars in Arcade. */
export function Placeholder({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("relative flex size-full flex-col items-center justify-center", compact ? "gap-1" : "gap-2", "bg-[radial-gradient(circle_at_30%_20%,var(--muted),transparent_70%)] text-muted-foreground")}>
      <ImageOffIcon className={cn("size-6 opacity-60 arcade:hidden", compact && "size-4")} aria-hidden="true" />
      <div className="hidden arcade:contents">
        <Star className="absolute top-[22%] left-[18%] size-3" />
        <Star className="absolute top-[30%] right-[20%] size-2" />
        <Star className="absolute bottom-[24%] left-[30%] size-2" />
        <Planet className={cn("h-10 w-auto opacity-90", compact && "h-7")} />
      </div>
      <span className="text-xs">Preview not ready yet</span>
    </div>
  );
}

/**
 * One card. A published page's whole card is one link, the title's (a stretched link: its ::after covers the card), so the
 * "…" menu is never inside an <a>. An archived page, or one whose link was not kept, is not a link.
 */
export function PageCard({
  page,
  busy,
  can,
  selected,
  where,
  onSelect,
  onMove,
  onMoveSpace,
  onArchive,
  onRestore,
  onSwitch,
  onVisitors,
  onShare,
  onPin,
  onCopyLink,
  onName,
  say,
}: {
  page: PageData;
  busy: boolean;
  /** What the person may do here: everything in the personal space, by role in a shared one. An action not allowed is not offered. */
  can: Can;
  selected: boolean;
  /** In a search: the folder the page lives in, as a path, and its address. Null at the top level or outside a search. */
  where: { label: string; to: string } | null;
  onSelect: (page: PageData, checked: boolean) => void;
  onMove: (page: PageData) => void;
  /** Opens "Move to a space…" (offered only where `can.moveSpace` says it can succeed). */
  onMoveSpace: (page: PageData) => void;
  onArchive: (page: PageData) => void;
  onRestore: (page: PageData) => void;
  /** Asks to make the page public, or private. */
  onSwitch: (page: PageData) => void;
  /** Asks to let visitors with the link change the page's data, or stops them at once (a public page only). */
  onVisitors: (page: PageData) => void;
  onShare: (page: PageData) => void;
  /** Pins the page (`pinned` true) or unpins it. */
  onPin: (page: PageData, pinned: boolean) => void;
  /** Copies the page's link (T-0188): the public address, or the app's address of the page for a private page. */
  onCopyLink: (page: PageData) => void;
  /** Opens "Short name…" (offered only where the page's owner has a domain, T-0246). */
  onName: (page: PageData) => void;
  /** Says how a copy of the short address went. */
  say: (ok: boolean, text: string) => void;
}) {
  const drag = useDraggable({ id: `page:${page.id}`, data: { label: `the page ${page.title}` }, disabled: !can.file });
  const archived = page.state !== "published";
  // Every published page opens in the app's page view, in this tab, public or not (T-0188); its public address is a Copy link away.
  const inApp = page.state === "published";
  // The picture is asked for by its address, which carries the version. An answer that is not a picture (none yet) leaves the
  // placeholder showing; it is remembered for this version only, so a later version is asked again.
  const [missing, setMissing] = useState<number | null>(null);
  return (
    <Card
      ref={drag.setNodeRef}
      {...drag.listeners}
      data-page-card={page.id}
      className={cn("page-card relative min-w-0 gap-0 overflow-hidden p-0 focus-within:ring-2 focus-within:ring-ring hover:shadow-md", archived && "opacity-80", drag.isDragging && "opacity-40", selected && "ring-2 ring-primary")}
    >
      <div className={cn("relative aspect-[1200/630] w-full overflow-hidden border-b bg-muted", archived && "grayscale")}>
        <Placeholder />
        <div className="absolute inset-x-1 top-1 z-10 flex items-start justify-between">
          <Tick label={`the page ${page.title}`} checked={selected} onChange={(checked) => onSelect(page, checked)} className="rounded-md bg-background/80" />
          {can.file && <DragHandle label={`the page ${page.title}`} attributes={drag.attributes} setRef={drag.setActivatorNodeRef} className="bg-background/80" />}
        </div>
        {missing !== page.version && (
          <img
            src={`/_api/pages/${page.id}/picture?v=${page.version}`}
            alt=""
            width={1200}
            height={630}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-top"
            onError={() => setMissing(page.version)}
          />
        )}
      </div>
      <div className="flex items-start gap-2 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-heading text-sm leading-snug font-medium">
            {inApp ? (
              <Link to={`/pages/${page.id}`} className="outline-none after:absolute after:inset-0 after:z-0 after:content-['']">
                {page.title}
              </Link>
            ) : (
              <span>{page.title}</span>
            )}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>v{page.version}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={page.updatedAt} title={page.updatedAt}>Published {when(page.updatedAt)}</time>
            {page.pinnedAt !== null && (
              // T-0202: with no hover the pin button is always there, pinned or not, so the card says "Pinned" in words too; where there is a hover the pressed pin button already does.
              <Badge variant="outline" data-pinned-mark className="hidden border-primary/50 text-primary [@media(hover:none)]:inline-flex">
                <PinIcon className="fill-primary/30" aria-hidden="true" />
                Pinned
              </Badge>
            )}
            <VisibilityBadge page={page} />
            {page.state === "archived" && <Badge variant="secondary">Archived</Badge>}
            {page.state === "removed" && <Badge variant="outline" className="border-destructive text-destructive">Removed by Spectral Plane</Badge>}
            {page.openComments > 0 && (
              // A link to the commenting view, above the stretched card link as the menu button is, so that it never opens the public page.
              <Badge asChild variant="secondary" className="relative z-10 gap-1">
                <Link to={`/pages/${page.id}`}>
                  <MessageSquareIcon className="size-3" aria-hidden="true" />
                  {page.openComments} open
                  <span className="sr-only top-0 left-0"> comments, open the commenting view</span>
                </Link>
              </Badge>
            )}
          </div>
          <ShortAddress page={page} say={say} className="mt-0.5" />
          {where !== null && (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
              <FolderIcon className="size-3 shrink-0" aria-hidden="true" />
              <span className="shrink-0">In</span>
              <Link to={where.to} className="relative z-10 min-w-0 truncate underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">{where.label}</Link>
            </p>
          )}
        </div>
        {can.visibility && <VisitorsButton page={page} onVisitors={onVisitors} />}
        <PinButton page={page} onPin={onPin} />
        <ActionsMenu
          page={page}
          busy={busy}
          can={can}
          onMove={onMove}
          onMoveSpace={onMoveSpace}
          onPin={onPin}
          onSwitch={onSwitch}
          onVisitors={onVisitors}
          onShare={onShare}
          onCopyLink={onCopyLink}
          onName={onName}
          action={
            !can.archive
              ? null
              : page.state === "published"
              ? { label: "Archive", icon: <ArchiveIcon />, destructive: true, run: onArchive }
              : page.state === "archived" && page.putBackId !== null
                ? { label: "Restore", icon: <ArchiveRestoreIcon />, destructive: false, run: onRestore }
                : null
          }
        />
      </div>
    </Card>
  );
}

interface Action {
  label: string;
  icon: React.ReactNode;
  destructive: boolean;
  run: (page: PageData) => void;
}

/**
 * The pin on a card: a toggle button that says what it does in its name and whether the page is pinned in its pressed state. It shows on hover and
 * focus where there is a hover, always on touch, and always while the page is pinned (the pin mark; `.pin-button` in app.css).
 */
function PinButton({ page, onPin }: { page: PageData; onPin: (page: PageData, pinned: boolean) => void }) {
  const pinned = page.pinnedAt !== null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={pinned}
      aria-label={`${pinned ? "Unpin" : "Pin"} ${page.title}`}
      title={pinned ? "Unpin" : "Pin"}
      onClick={() => onPin(page, !pinned)}
      className={cn("pin-button relative z-10 -mt-1 size-10 shrink-0 cursor-pointer md:size-8", pinned ? "text-primary" : "text-muted-foreground")}
    >
      <PinIcon className={cn(pinned && "fill-primary/30")} />
    </Button>
  );
}

/**
 * The mark of a public, published page's card (T-0153): whether visitors with the link can change what the page saves. A toggle built like the pin
 * (`.pin-button`): muted and shown on hover or focus while view only, in the primary colour and always shown while visitors can change data.
 * Pressing it does what the menu item does (`onVisitors`: the confirmation to allow, at once to stop). A private or archived page has none.
 */
function VisitorsButton({ page, onVisitors }: { page: PageData; onVisitors: (page: PageData) => void }) {
  if (page.state !== "published" || page.visibility !== "public") return null;
  const on = page.visitorsCanChange;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-visitors-mark={on ? "on" : "off"}
      aria-pressed={on}
      aria-label={on ? `Visitors can change ${page.title}'s data. Stop them…` : `Visitors can only view ${page.title}'s data. Let them change it…`}
      title={on ? "Visitors can change data. Stop them" : "Visitors can only view. Let them change data"}
      onClick={() => onVisitors(page)}
      className={cn("pin-button relative z-10 -mt-1 size-10 shrink-0 cursor-pointer md:size-8", on ? "text-primary" : "text-muted-foreground")}
    >
      {on ? <PencilIcon className="fill-primary/30" /> : <PencilOffIcon />}
    </Button>
  );
}

function ActionsMenu({ page, action, busy, can, onMove, onMoveSpace, onSwitch, onVisitors, onShare, onPin, onCopyLink, onName }: { onName: (page: PageData) => void; page: PageData; action: Action | null; busy: boolean; can: Can; onMove: (page: PageData) => void; onMoveSpace: (page: PageData) => void; onSwitch: (page: PageData) => void; onVisitors: (page: PageData) => void; onShare: (page: PageData) => void; onPin: (page: PageData, pinned: boolean) => void; onCopyLink: (page: PageData) => void }) {
  const published = page.state === "published";
  // The Access group has an item only for a published page, by what the person may do.
  const hasAccess = published && (can.share || can.visibility);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative z-10 -mt-1 -mr-1.5 size-10 shrink-0 text-muted-foreground md:size-8" aria-label={`Actions for ${page.title}`}>
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {/* T-0223: grouped like the page view's menu (T-0218). A group with nothing for this page and person is not drawn, separator included. */}
        <DropdownMenuGroup>
          {!published && (
            // A published page's tile is a link to this same view (the stretched title link), so only a card that is not a link keeps the item.
            <DropdownMenuItem asChild>
              <Link to={`/pages/${page.id}`}>
                <MessageSquareIcon />
                Comments
              </Link>
            </DropdownMenuItem>
          )}
          {published && (
            <DropdownMenuItem onSelect={() => onCopyLink(page)}>
              <LinkIcon />
              Copy link
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Organize</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onPin(page, page.pinnedAt === null)}>
            {page.pinnedAt === null ? <PinIcon /> : <PinOffIcon />}
            {page.pinnedAt === null ? "Pin" : "Unpin"}
          </DropdownMenuItem>
          {can.file && (
            <DropdownMenuItem onSelect={() => onMove(page)}>
              <FolderIcon />
              Move to…
            </DropdownMenuItem>
          )}
          {can.moveSpace && published && (
            <DropdownMenuItem onSelect={() => onMoveSpace(page)}>
              <ArrowRightLeftIcon />
              Move to a space…
            </DropdownMenuItem>
          )}
          {page.domain !== undefined && (
            <DropdownMenuItem onSelect={() => onName(page)}>
              <TagIcon />
              Short name…
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        {hasAccess && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Access</DropdownMenuLabel>
              {can.share && published && (
                <DropdownMenuItem onSelect={() => onShare(page)}>
                  <UsersIcon />
                  Sharing…
                </DropdownMenuItem>
              )}
              {can.visibility && published && (
                <DropdownMenuItem disabled={busy} onSelect={() => onSwitch(page)}>
                  {page.visibility === "restricted" ? <GlobeIcon /> : <LockIcon />}
                  {switchLabel(page)}
                </DropdownMenuItem>
              )}
              {can.visibility && published && page.visibility === "public" && (
                <DropdownMenuItem disabled={busy} onSelect={() => onVisitors(page)}>
                  <UsersIcon />
                  {visitorsLabel(page)}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
          </>
        )}
        {action !== null && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant={action.destructive ? "destructive" : "default"} disabled={busy} onSelect={() => action.run(page)}>
              {action.icon}
              {action.label}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
