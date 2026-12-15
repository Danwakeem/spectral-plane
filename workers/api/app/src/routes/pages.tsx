import { useState } from "react";
import { ArchiveIcon, BotIcon, KeyRoundIcon } from "lucide-react";
import { useFetcher, useLoaderData, useRouteLoaderData, type ActionFunctionArgs } from "react-router";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { archivePage, getPages, restorePage, type PageData, type SessionData } from "@/lib/api";

export const loader = () => getPages();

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
          <Button asChild size="sm">
            <a href="/keys"><KeyRoundIcon />Make a key</a>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function Component() {
  const pages = useLoaderData() as PageData[];
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const [confirming, setConfirming] = useState<PageData | null>(null);
  const busy = fetcher.state !== "idle";
  const published = pages.filter((p) => p.state === "published");
  const archived = pages.filter((p) => p.state !== "published");
  const send = (fields: Record<string, string>) => void fetcher.submit({ csrf: session.csrf, ...fields }, { method: "post" });

  const grid = (list: PageData[], isPublished: boolean) =>
    list.length === 0 ? (
      <Empty published={isPublished} />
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
      <div className="sky relative mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">Pages</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything your agents have published as you.</p>
        </div>
        <TabsList className="max-md:group-data-[orientation=horizontal]/tabs:h-12">
          <TabsTrigger value="published">Published <span className="ml-1 text-muted-foreground">{published.length}</span></TabsTrigger>
          <TabsTrigger value="archived">Archived <span className="ml-1 text-muted-foreground">{archived.length}</span></TabsTrigger>
        </TabsList>
      </div>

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
