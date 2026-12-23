// Browse (T-0152, R-0022): the curated templates under their categories, a search over the list already loaded (T-0242), and "Make my copy". The words of a template are ours and are drawn as text, never as markup.
// A copy is made by the person's own session and form token through the router's action; on success the router sends the person to the new page.
import { useState } from "react";
import { CalendarDaysIcon, CircleQuestionMarkIcon, FileTextIcon, GlobeIcon, LayoutTemplateIcon, LightbulbIcon, ListChecksIcon, LockIcon, MilestoneIcon, PartyPopperIcon, PlaneIcon, ScaleIcon, SearchIcon, type LucideIcon } from "lucide-react";
import { Link, redirect, useFetcher, useLoaderData, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { copyTemplate, getSpaces, getTemplates, type SessionData, type SpaceData, type TemplateData } from "@/lib/api";
import { canIn, pagesAddress } from "@/lib/spaces";

interface Listed {
  templates: TemplateData[];
  /** The shared space a copy is made in (`?space=`), or null for the person's own. */
  space: SpaceData | null;
  /** The address names a space the person may not make pages in (not theirs, or a Viewer): nothing is offered. */
  spaceMissing: boolean;
}

export async function loader({ request }: LoaderFunctionArgs): Promise<Listed> {
  const named = new URL(request.url).searchParams.get("space");
  const [templates, spaces] = await Promise.all([getTemplates(), named === null ? [] : getSpaces()]);
  const space = named === null ? null : (spaces.find((s) => s.id === named && canIn(s).template) ?? null);
  return { templates, space, spaceMissing: named !== null && space === null };
}

export interface Outcome {
  ok: boolean;
  message: string;
}

/** The words after a refused copy: fixed, chosen by the code, never the server's. */
const FAILED: Record<string, string> = {
  rate_limited: "Nothing was made: too many requests at once. Wait a moment and try again.",
  limit_reached: "Nothing was made: your account has reached one of its limits. Archive a page you no longer need, or try again tomorrow.",
  not_found: "Nothing was made: that template is not in the list any more. Reload the screen.",
  unavailable: "Your copy was made, but it could not be filled in. It is in your Pages: archive it and try again.",
};

/** The server's address for a public copy, if it is a plain http(s) viewer page link (`/a/<link>`) and nothing else. */
function viewerLink(address: string): string | null {
  try {
    const url = new URL(address);
    return (url.protocol === "https:" || url.protocol === "http:") && /^\/a\/[A-Za-z0-9_-]+$/.test(url.pathname) && !url.search && !url.hash && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

export async function action({ request }: ActionFunctionArgs): Promise<Outcome | Response> {
  const form = await request.formData();
  const visibility = form.get("visibility") === "restricted" ? "restricted" : "public";
  // Only a ticked box on a public copy says anything about visitors; a private copy never carries it.
  const visitors = visibility === "public" && form.get("visitors") === "yes" && form.get("space") === null;
  // A copy in a shared space is private to the space whatever is sent; the space is named in the form, never left empty.
  const space = form.get("space") === null || form.get("space") === "" ? null : String(form.get("space"));
  const done = await copyTemplate(String(form.get("csrf") ?? ""), String(form.get("templateId") ?? ""), space === null ? visibility : "restricted", visitors, space);
  if (done.ok && typeof done.body.artifactId === "string") {
    // A public copy goes to the public link the server answered with (where its card on Pages leads); the address is the answer's own, checked to be a viewer page link.
    const link = typeof done.body.viewUrl === "string" ? viewerLink(done.body.viewUrl) : null;
    return redirect(link ?? `/pages/${encodeURIComponent(done.body.artifactId)}`);
  }
  return { ok: false, message: FAILED[done.ok ? "" : done.code] ?? "Nothing was made. Please try again." };
}

/** What a template looks like until it has a picture of its own: five lanes of small cards, drawn here. */
function BoardMark() {
  const lanes = [2, 1, 1, 2, 3];
  return (
    <div className="flex h-full w-full items-stretch gap-1.5 p-4" aria-hidden="true">
      {lanes.map((cards, lane) => (
        <div key={lane} className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-md border bg-card/60 p-1.5">
          <span className="h-1 w-3/4 rounded-full bg-primary/40" />
          {Array.from({ length: cards }, (_, card) => (
            <span key={card} className="h-5 rounded-sm border bg-card" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** One icon for each page template, by its id. */
const ICONS: Record<string, LucideIcon> = {
  rsvp: PartyPopperIcon,
  trip: PlaneIcon,
  calendar: CalendarDaysIcon,
  quiz: CircleQuestionMarkIcon,
  explainer: LightbulbIcon,
  plan: MilestoneIcon,
  summary: FileTextIcon,
  comparison: ScaleIcon,
  list: ListChecksIcon,
};

function Mark({ template }: { template: TemplateData }) {
  if (template.id === "board") return <BoardMark />;
  const Icon = ICONS[template.id] ?? LayoutTemplateIcon;
  return (
    <div className="grid h-full place-items-center" aria-hidden="true">
      <Icon className="size-10 text-primary/60" strokeWidth={1.5} />
    </div>
  );
}

/** The headings, in the order they are shown. */
const CATEGORIES: readonly TemplateData["category"][] = ["Events", "Planning", "Explain and share", "Fun"];

/** The dialog's inside: mounted only while it is open, so the choices start at Public, unticked, every time. */
function CopyBody({ template, space, onClose }: { template: TemplateData; space: SpaceData | null; onClose: () => void }) {
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const [visibility, setVisibility] = useState<"public" | "restricted">(space === null ? "public" : "restricted");
  const [visitors, setVisitors] = useState(false);
  const busy = fetcher.state !== "idle";
  const said = fetcher.data && "message" in fetcher.data ? fetcher.data : undefined;
  const make = () => void fetcher.submit({ csrf: session.csrf, templateId: template.id, visibility, ...(visibility === "public" && visitors ? { visitors: "yes" } : {}), ...(space === null ? {} : { space: space.id }) }, { method: "post" });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{template.title}</DialogTitle>
        <DialogDescription>{template.description}</DialogDescription>
      </DialogHeader>
      {template.note !== undefined && <p className="rounded-md border bg-muted/50 px-3 py-2 text-sm">{template.note}</p>}
      <RadioGroup value={visibility} onValueChange={(next) => setVisibility(next === "restricted" ? "restricted" : "public")} aria-label="Who can see your copy" className="gap-4">
        {space === null && <div className="flex items-start gap-3">
          <RadioGroupItem value="public" id="copy-public" className="mt-0.5" />
          <div className="grid flex-1 gap-1">
            <Label htmlFor="copy-public" className="gap-1.5"><GlobeIcon className="size-4" aria-hidden="true" />Public</Label>
            <p className="text-sm text-muted-foreground">Anyone with the link can see it.</p>
            {visibility === "public" && (
              <div className="mt-2 flex items-start gap-3">
                <Checkbox id="copy-visitors" checked={visitors} onCheckedChange={(next) => setVisitors(next === true)} className="mt-0.5" />
                <div className="grid gap-1">
                  <Label htmlFor="copy-visitors">Anyone with the link can change its data</Label>
                  <p className="text-sm text-muted-foreground">They can change what the page saves, such as ticks and votes, but not how it looks.</p>
                </div>
              </div>
            )}
          </div>
        </div>}
        <div className="flex items-start gap-3">
          <RadioGroupItem value="restricted" id="copy-private" className="mt-0.5" />
          <div className="grid flex-1 gap-1">
            <Label htmlFor="copy-private" className="gap-1.5"><LockIcon className="size-4" aria-hidden="true" />Private</Label>
            <p className="text-sm text-muted-foreground">{space === null ? "Only you, signed in to this app." : "Only the people in this space, signed in to this app. It can be made public afterwards, where the space allows it."}</p>
          </div>
        </div>
      </RadioGroup>
      {said && <p role="alert" className="text-sm text-destructive">{said.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" onClick={make} disabled={busy}>{busy ? "Making your copy…" : "Make my copy"}</Button>
      </DialogFooter>
    </>
  );
}

export function Component() {
  const { templates, space, spaceMissing } = useLoaderData() as Listed;
  const [picked, setPicked] = useState<TemplateData | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<TemplateData["category"] | null>(null);
  const words = query.trim().toLowerCase();
  const found = templates.filter((t) => (category === null || t.category === category) && `${t.title}\n${t.description}\n${t.category}`.toLowerCase().includes(words));
  return (
    <div className="space-y-6">
      <div className="sky relative">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Browse</h1>
        <p className="mt-1 text-sm text-muted-foreground">{space === null ? "Start a page of your own from a template. It is yours to change, with your agent." : "Start a page in this space from a template."}</p>
        {space !== null && <p className="mt-2 text-sm">In the space <strong data-space-name="">{space.name}</strong>. <Link to={pagesAddress(space.id)} className="underline">Back to its pages</Link></p>}
      </div>
      {spaceMissing && (
        <p role="alert" className="rounded-md border border-destructive px-4 py-2.5 text-sm text-destructive">
          You cannot make pages in that space. <Link to="/browse" className="underline">Make one of your own</Link>
        </p>
      )}

      <div className="space-y-3">
        <div className="relative max-w-sm">
          <Label htmlFor="template-search" className="sr-only">Search templates</Label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="template-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates" autoComplete="off" className="pl-9 max-md:h-10" />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
          {[null, ...CATEGORIES].map((name) => (
            <Button key={name ?? "all"} type="button" size="sm" variant={category === name ? "default" : "outline"} aria-pressed={category === name} onClick={() => setCategory(name)}>{name ?? "All"}</Button>
          ))}
        </div>
      </div>

      {found.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          No templates match your search. <button type="button" onClick={() => setQuery("")} className="cursor-pointer underline">Clear search</button>
        </p>
      )}

      {CATEGORIES.filter((name) => found.some((t) => t.category === name)).map((name) => (
        <section key={name} aria-label={name} className="space-y-3">
          <h2 className="font-heading text-xl font-semibold tracking-tight">{name}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {found.filter((t) => t.category === name).map((template) => (
              <li key={template.id}>
                <Card className="h-full overflow-hidden py-0 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
                  <button type="button" onClick={() => setPicked(template)} className="flex h-full w-full cursor-pointer flex-col text-left outline-none" aria-label={`${template.title}: make a copy`}>
                    <div className="aspect-[5/2] w-full border-b bg-muted/50 sm:aspect-[16/9]"><Mark template={template} /></div>
                    <CardHeader className="py-4">
                      <CardTitle>{template.title}</CardTitle>
                      <CardDescription>{template.description}</CardDescription>
                    </CardHeader>
                  </button>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Dialog open={picked !== null} onOpenChange={(open) => !open && setPicked(null)}>
        <DialogContent>{picked && <CopyBody template={picked} space={space} onClose={() => setPicked(null)} />}</DialogContent>
      </Dialog>
    </div>
  );
}
