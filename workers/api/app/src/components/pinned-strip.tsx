import { useState } from "react";
import { FolderIcon, LockIcon, PencilIcon, PinIcon } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import type { PageData } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Placeholder } from "./page-card";

/**
 * One tile of the Pinned strip (T-0131): a small 16:9 picture, the title on one line, where the page lives if in a folder, and the pin
 * button that unpins. The title is a stretched link, as on a card, so the pin button is never inside an <a>. No tick box, not draggable:
 * the page's own card below is where it is selected and moved.
 */
function Tile({ page, where, onPin }: { page: PageData; where: { label: string; to: string } | null; onPin: (page: PageData, pinned: boolean) => void }) {
  const restricted = page.visibility === "restricted";
  const link = !restricted ? page.openUrl : null;
  const [missing, setMissing] = useState<number | null>(null);
  const stretched = "outline-none after:absolute after:inset-0 after:z-0 after:content-['']";
  return (
    <li
      data-pin-tile={page.id}
      className="relative w-44 shrink-0 overflow-hidden rounded-xl border border-primary/40 bg-card text-card-foreground shadow-xs focus-within:ring-2 focus-within:ring-ring hover:shadow-md sm:w-48"
    >
      <div className="relative aspect-video w-full overflow-hidden border-b bg-muted">
        <Placeholder compact />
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
        {page.state === "published" && page.visibility === "public" && page.visitorsCanChange && (
          <span
            data-visitors-mark="on"
            role="img"
            aria-label="Visitors can change this page's data"
            title="Visitors can change data"
            className="absolute bottom-1 left-1 z-10 flex size-5 items-center justify-center rounded-full bg-background/80 text-primary"
          >
            <PencilIcon className="size-3 fill-primary/30" aria-hidden="true" />
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed
          aria-label={`Unpin ${page.title}`}
          title="Unpin"
          onClick={() => onPin(page, false)}
          className="absolute top-0.5 right-0.5 z-10 size-10 cursor-pointer bg-background/80 text-primary hover:bg-background md:size-8"
        >
          <PinIcon className="fill-primary/30" />
        </Button>
      </div>
      <div className="px-2.5 py-2">
        <h3 className="flex items-center gap-1 font-heading text-[13px] leading-snug font-medium">
          {restricted && <LockIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0 truncate">
            {restricted ? (
              <Link to={`/pages/${page.id}`} className={stretched}>
                {page.title}
                <span className="sr-only top-0 left-0"> (private)</span>
              </Link>
            ) : link === null ? (
              page.title
            ) : (
              <a href={link} target="_blank" rel="noopener noreferrer" className={stretched}>
                {page.title}
                <span className="sr-only top-0 left-0"> (opens in a new tab)</span>
              </a>
            )}
          </span>
        </h3>
        {where !== null && (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <FolderIcon className="size-3 shrink-0" aria-hidden="true" />
            <span className="shrink-0">In</span>
            <Link to={where.to} className="relative z-10 min-w-0 truncate underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">{where.label}</Link>
          </p>
        )}
      </div>
    </li>
  );
}

/** The Pinned strip: one row that scrolls sideways when the tiles do not fit; the page itself never does. */
export function PinnedStrip({ pages, whereOf, onPin }: { pages: PageData[]; whereOf: (page: PageData) => { label: string; to: string } | null; onPin: (page: PageData, pinned: boolean) => void }) {
  return (
    <section aria-labelledby="pinned-heading" data-pinned-section className={cn("mb-6 min-w-0")}>
      <h2 id="pinned-heading" className="mb-2 flex items-center gap-2 font-heading text-lg font-semibold tracking-tight">
        <PinIcon className="size-4 text-primary" aria-hidden="true" />
        Pinned
        <span className="text-sm font-normal text-muted-foreground">{pages.length}</span>
      </h2>
      <ul data-pinned-strip className="flex gap-3 overflow-x-auto px-1 pt-1 pb-3">
        {pages.map((page) => (
          <Tile key={page.id} page={page} where={whereOf(page)} onPin={onPin} />
        ))}
      </ul>
    </section>
  );
}
