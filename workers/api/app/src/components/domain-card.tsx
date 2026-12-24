// A space's own domain (T-0260, R-0027 §8): in a space's settings and, for the person's own space, on the Account page. It shows the form,
// then the one DNS record to add, the state, "Check again" and "Remove". What it shows is what the server last said: the person presses to
// move it on, and nothing here waits or polls. Names and reasons are drawn as text only.
import { useState } from "react";
import { CopyIcon, GlobeIcon, Trash2Icon } from "lucide-react";
import { useFetcher } from "react-router";
import { ConfirmButton, Said, type Outcome } from "@/components/list-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DomainData, DomainLoad } from "@/lib/api";

const STATES: Record<DomainData["state"], { label: string; line: string }> = {
  waiting: { label: "Waiting for DNS", line: "Add this record where your domain’s DNS is managed, then press Check again." },
  issuing: { label: "Issuing the certificate", line: "The record is right. The certificate is being issued, which usually takes a few minutes." },
  live: { label: "Live", line: "Keep the record in place: the domain works only while it is there." },
  failed: { label: "Not connected", line: "" },
};

export function DomainCard({ load, space, csrf }: { load: DomainLoad; space: string | null; csrf: string }) {
  const fetcher = useFetcher<Outcome | null>();
  const busy = fetcher.state !== "idle";
  const [copied, setCopied] = useState<Outcome | undefined>(undefined);
  const send = (fields: Record<string, string>) => {
    setCopied(undefined);
    void fetcher.submit({ csrf, ...(space === null ? {} : { space }), ...fields }, { method: "post", action: "/domain" });
  };
  const copy = async (what: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied({ ok: true, message: `${what} copied.` });
    } catch {
      setCopied({ ok: false, message: `Could not copy. Select the ${what.toLowerCase()} and copy it by hand.` });
    }
  };
  const domain = load.kind === "ok" ? load.domain : null;

  return (
    <Card data-domain="">
      <CardHeader>
        <CardTitle>Domain</CardTitle>
        <CardDescription>
          Show {space === null ? "your" : "this space’s"} public pages at a subdomain of a domain you own, such as pages.yourdomain.com. Only pages that are public and have a short name appear there.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Not while the screen is read again: the words and the state they speak of are drawn together (T-0258). */}
        <Said outcome={fetcher.state === "idle" ? (copied ?? fetcher.data ?? undefined) : undefined} />

        {load.kind === "unavailable" && <p className="text-sm text-muted-foreground">Domains are not available yet.</p>}
        {load.kind === "failed" && <p className="text-sm text-muted-foreground">The domain could not be loaded just now. Please try again in a moment.</p>}

        {load.kind === "ok" && domain === null && (
          <fetcher.Form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              send({ intent: "connect", hostname: String(new FormData(event.currentTarget).get("hostname") ?? "") });
            }}
          >
            <Label htmlFor="domain-name">Subdomain to connect</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="domain-name" name="hostname" placeholder="pages.yourdomain.com" autoComplete="off" autoCapitalize="none" spellCheck={false} className="max-w-xs max-md:h-10" />
              <Button type="submit" disabled={busy} className="max-md:h-10">
                <GlobeIcon />
                Connect
              </Button>
            </div>
          </fetcher.Form>
        )}

        {domain !== null && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span data-domain-name="" className="font-medium [overflow-wrap:anywhere]">{domain.hostname}</span>
              <Badge variant={domain.state === "live" ? "default" : domain.state === "failed" ? "destructive" : "outline"} data-domain-state={domain.state}>
                {STATES[domain.state].label}
              </Badge>
            </div>
            {domain.state === "live" && (
              <p className="text-sm">
                Your address:{" "}
                <a href={`https://${domain.hostname}/`} target="_blank" rel="noreferrer" className="font-mono underline underline-offset-4 [overflow-wrap:anywhere]">
                  https://{domain.hostname}
                </a>
                . Only public pages with a short name appear there.
              </p>
            )}
            <p className="text-sm text-muted-foreground">{domain.state === "failed" ? domain.reason : STATES[domain.state].line}</p>
            <dl className="space-y-2 rounded-lg border p-3 text-sm">
              <div className="flex items-center gap-3">
                <dt className="w-14 shrink-0 text-muted-foreground">Type</dt>
                <dd className="font-mono">{domain.record.type}</dd>
              </div>
              {([["Name", domain.record.name], ["Target", domain.record.target]] as const).map(([label, value]) => (
                <div key={label} className="flex items-center gap-3">
                  <dt className="w-14 shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 flex-1 font-mono [overflow-wrap:anywhere]" data-record={label.toLowerCase()}>{value}</dd>
                  <dd>
                    <Button type="button" variant="ghost" size="icon" className="size-10 md:size-8" aria-label={`Copy the record’s ${label.toLowerCase()}`} title="Copy" onClick={() => void copy(label, value)}>
                      <CopyIcon className="size-4" />
                    </Button>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              Set it to DNS only if there is a proxy choice. If your DNS host adds your domain to the name by itself, type only the part before it.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" className="max-md:h-10" disabled={busy} onClick={() => send({ intent: "check" })}>
                Check again
              </Button>
              <ConfirmButton
                label="Remove"
                icon={<Trash2Icon />}
                title={`Remove ${domain.hostname}?`}
                description="Nothing is served at this address from that moment. Your pages and their short names stay."
                confirm="Remove"
                disabled={busy}
                onConfirm={() => send({ intent: "remove" })}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
