import { useState } from "react";
import { ArchiveIcon, BotIcon, KeyRoundIcon, SearchIcon, SearchXIcon, XIcon } from "lucide-react";
import { Form, Link, useFetcher, useLoaderData, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Notices, dismiss } from "@/components/notices";
import { PageCard } from "@/components/page-card";
import { Planet, Star } from "@/components/planet";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { archivePage, getLanding, getPages, restorePage, type LandingData, type PageData, type SessionData } from "@/lib/api";

interface Listed {
  pages: PageData[];
  /** The search text as it is in the address, or null. */
  q: string | null;
  /** The server refused the text (empty, or over 100 characters). */
  refused: boolean;
  /** The notices for a person just signed in, or null. */
  landing: LandingData | null;
}

/** The search lives in the address (`?q=`), so it survives a reload and Back; the server filters by title. */
export async function loader({ request }: LoaderFunctionArgs): Promise<Listed> {
  const search = new URL(request.url).searchParams;
  const q = search.get("q");
  const [listed, landing] = await Promise.all([getPages(q), getLanding(search)]);
  return { q, ...listed, landing };
}

/** What the screen says after a change: fixed words, chosen by a fixed key, never the server's text. */
const FAILED: Record<string, string> = {
  conflict: "Nothing was changed: the page is not as the list showed it. The list is current now.",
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
  const archiving = form.get("intent") === "archive";
  const done = archiving ? await archivePage(csrf, artifactId) : await restorePage(csrf, artifactId, Number(form.get("putBackId")));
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

function NoMatch({ q }: { q: string }) {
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
          <Link to="/pages"><XIcon />Clear search</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function Empty({ published }: { published: boolean }) {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <EmptyMark published={published} />
        <div>
          <p className="font-medium">{published ? "No pages yet" : "Nothing archived"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {published ? "Connect an agent and ask it to publish your first page. It will show up here with a preview." : "Pages you archive wait here. You can restore them any time."}
          </p>
        </div>
        {published && (
          <Button asChild size="sm" className="max-md:h-10">
            <Link to="/access"><KeyRoundIcon />Make a key</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function Component() {
  const { pages, q, refused, landing } = useLoaderData() as Listed;
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const [confirming, setConfirming] = useState<PageData | null>(null);
  const busy = fetcher.state !== "idle";
  const published = pages.filter((p) => p.state === "published");
  const archived = pages.filter((p) => p.state !== "published");
  const send = (fields: Record<string, string>) => void fetcher.submit({ csrf: session.csrf, ...fields }, { method: "post" });

  const searching = q !== null && q !== "";
  const grid = (list: PageData[], isPublished: boolean) =>
    list.length === 0 ? (
      refused ? null : searching ? <NoMatch q={q} /> : <Empty published={isPublished} />
    ) : (
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((page) => (
          <PageCard
            key={page.id}
            page={page}
            busy={busy}
            onArchive={setConfirming}
            onRestore={(p) => send({ intent: "restore", artifactId: p.id, putBackId: String(p.putBackId) })}
          />
        ))}
      </div>
    );

  return (
    <Tabs defaultValue="published">
      <div className="sky relative mb-6">
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">Pages</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything your agents have published as you.</p>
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
        <Button type="submit" variant="outline" className="max-md:h-10">Search</Button>
        {searching && (
          <Button asChild variant="ghost" className="max-md:h-10">
            <Link to="/pages"><XIcon />Clear</Link>
          </Button>
        )}
      </Form>
      {refused && <p role="alert" className="mb-4 rounded-md border border-destructive px-4 py-2.5 text-sm text-destructive">Search for 1 to 100 characters of text. Nothing was searched.</p>}

      <TabsList className="mb-6 max-md:group-data-[orientation=horizontal]/tabs:h-12">
        <TabsTrigger value="published">Published <span className="ml-1 text-muted-foreground">{published.length}</span></TabsTrigger>
        <TabsTrigger value="archived">Archived <span className="ml-1 text-muted-foreground">{archived.length}</span></TabsTrigger>
      </TabsList>

      {fetcher.data && (
        <p role={fetcher.data.ok ? "status" : "alert"} className={`mb-4 rounded-md border px-4 py-2.5 text-sm ${fetcher.data.ok ? "bg-muted/50" : "border-destructive text-destructive"}`}>
          {fetcher.data.message}
        </p>
      )}

      <TabsContent value="published">{grid(published, true)}</TabsContent>
      <TabsContent value="archived">{grid(archived, false)}</TabsContent>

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
    </Tabs>
  );
}
