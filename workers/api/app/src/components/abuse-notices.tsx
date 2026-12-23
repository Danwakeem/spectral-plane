// The signs of abuse on Access (T-0239): fixed words and numbers, beside the thing they concern and its Revoke.
import { TriangleAlertIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { NoticeData, NoticesData } from "@/lib/api";

const day = (daysAgo: number) => (daysAgo <= 1 ? "yesterday" : `${daysAgo} days ago`);
const n = (count: number) => count.toLocaleString("en");

function words({ kind, count, usual, daysAgo }: NoticeData): string {
  if (kind === "limited") return `Limited ${n(count)} times ${day(daysAgo)}`;
  if (kind === "refused") return `${n(count)} keys or sign-ins were refused ${day(daysAgo)}`;
  if (kind === "sign_in_failed") return `${n(count)} sign-ins did not complete ${day(daysAgo)}`;
  return `${n(count)} requests ${day(daysAgo)}, far more than usual (${usual ? `about ${n(usual)} a day` : "none in the days before"})`;
}

function Line({ children }: { children: string }) {
  return (
    <span className="flex items-start gap-1.5 text-xs font-medium text-destructive">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}

/** The notices of one key or agent, for its row; nothing where there are none. */
export function CredentialNotices({ notices, credential, id }: { notices: NoticesData | null; credential: "key" | "agent"; id: string }) {
  const found = notices?.credentials.filter((notice) => notice.credential === credential && notice.id === id) ?? [];
  if (found.length === 0) return null;
  return (
    <span className="mt-1.5 block space-y-1">
      {found.map((notice) => <Line key={notice.kind}>{`${words(notice)}. Not you? Revoke it.`}</Line>)}
    </span>
  );
}

/** The person's own browsers' notices, and, for the founder, the service's. */
export function AccountNotices({ notices }: { notices: NoticesData | null }) {
  if (notices === null) return <p role="alert" className="text-sm text-muted-foreground">Warnings about unusual activity could not be loaded just now.</p>;
  const service = notices.service ?? [];
  return (
    <>
      {notices.sessions.map((notice) => (
        <p key={notice.kind} role="alert" className="rounded-md border border-destructive px-4 py-2.5"><Line>{`Your signed-in browser: ${words(notice).toLowerCase()}. If that was not you, check your ways to sign in on Account.`}</Line></p>
      ))}
      {service.length > 0 && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle>Service warnings</CardTitle>
            <CardDescription>Only you, the founder, see these. They count callers with no valid key or sign-in, and the service's own keys.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {service.map((notice) => <p key={`${notice.label} ${notice.kind}`}><Line>{`${notice.label === null ? "Strangers" : `Key “${notice.label}”`}: ${words(notice).toLowerCase()}.`}</Line></p>)}
          </CardContent>
        </Card>
      )}
    </>
  );
}
