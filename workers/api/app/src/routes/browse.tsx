// Browse (T-0152, R-0022): the curated templates, and "Make my copy". The words of a template are ours and are drawn as text, never as markup.
// A copy is made by the person's own session and form token through the router's action; on success the router sends the person to the new page.
import { useState } from "react";
import { GlobeIcon, LockIcon } from "lucide-react";
import { redirect, useFetcher, useLoaderData, useRouteLoaderData, type ActionFunctionArgs } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { copyTemplate, getTemplates, type SessionData, type TemplateData } from "@/lib/api";

export const loader = () => getTemplates();

export interface Outcome {
  ok: boolean;
  message: string;
}

/** The words after a refused copy: fixed, chosen by the code, never the server's. */
const FAILED: Record<string, string> = {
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
  const visitors = visibility === "public" && form.get("visitors") === "yes";
  const done = await copyTemplate(String(form.get("csrf") ?? ""), String(form.get("templateId") ?? ""), visibility, visitors);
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

function Mark({ template }: { template: TemplateData }) {
  return template.id === "board" ? <BoardMark /> : <div className="grid h-full place-items-center text-muted-foreground" aria-hidden="true">{template.title}</div>;
}

/** The dialog's inside: mounted only while it is open, so the choices start at Public, unticked, every time. */
function CopyBody({ template, onClose }: { template: TemplateData; onClose: () => void }) {
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const [visibility, setVisibility] = useState<"public" | "restricted">("public");
  const [visitors, setVisitors] = useState(false);
  const busy = fetcher.state !== "idle";
  const said = fetcher.data && "message" in fetcher.data ? fetcher.data : undefined;
  const make = () => void fetcher.submit({ csrf: session.csrf, templateId: template.id, visibility, ...(visibility === "public" && visitors ? { visitors: "yes" } : {}) }, { method: "post" });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{template.title}</DialogTitle>
        <DialogDescription>{template.description}</DialogDescription>
      </DialogHeader>
      <RadioGroup value={visibility} onValueChange={(next) => setVisibility(next === "restricted" ? "restricted" : "public")} aria-label="Who can see your copy" className="gap-4">
        <div className="flex items-start gap-3">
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
        </div>
        <div className="flex items-start gap-3">
          <RadioGroupItem value="restricted" id="copy-private" className="mt-0.5" disabled={template.needsState} />
          <div className="grid flex-1 gap-1">
            <Label htmlFor="copy-private" className={`gap-1.5 ${template.needsState ? "opacity-60" : ""}`}><LockIcon className="size-4" aria-hidden="true" />Private</Label>
            <p className="text-sm text-muted-foreground">{template.needsState ? "Private boards need the app's state view, coming next." : "Only you, signed in to this app."}</p>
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
  const templates = useLoaderData() as TemplateData[];
  const [picked, setPicked] = useState<TemplateData | null>(null);
  return (
    <div className="space-y-6">
      <div className="sky relative">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Browse</h1>
        <p className="mt-1 text-sm text-muted-foreground">Start a page of your own from a template. It is yours to change, with your agent.</p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((template) => (
          <li key={template.id}>
            <Card className="h-full overflow-hidden py-0 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
              <button type="button" onClick={() => setPicked(template)} className="flex h-full w-full cursor-pointer flex-col text-left outline-none" aria-label={`${template.title}: make a copy`}>
                <div className="aspect-[16/9] w-full border-b bg-muted/50"><Mark template={template} /></div>
                <CardHeader className="py-4">
                  <CardTitle>{template.title}</CardTitle>
                  <CardDescription>{template.description}</CardDescription>
                </CardHeader>
              </button>
            </Card>
          </li>
        ))}
      </ul>

      <Dialog open={picked !== null} onOpenChange={(open) => !open && setPicked(null)}>
        <DialogContent>{picked && <CopyBody template={picked} onClose={() => setPicked(null)} />}</DialogContent>
      </Dialog>
    </div>
  );
}
