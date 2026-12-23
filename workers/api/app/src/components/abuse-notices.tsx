// The signs of abuse on Access (T-0239): fixed words and numbers, beside the thing they concern and its Revoke.
import { TriangleAlertIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { NoticesData } from "@/lib/api";
import { credentialLine, serviceLine, SERVICE_EXPLANATION, sessionLine } from "@/lib/notice-words";

function Line({ children }: { children: string }) {
  return (
    <span className="flex items-start gap-1.5 text-xs font-medium text-destructive">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}

/** The notices of one key or agent, for its row; nothing where there are none. */
export function CredentialNotices({ notices, credential, id, madeAt, inUse }: { notices: NoticesData | null; credential: "key" | "agent"; id: string; madeAt: string; inUse: boolean }) {
  const found = notices?.credentials.filter((notice) => notice.credential === credential && notice.id === id) ?? [];
  if (found.length === 0) return null;
  return (
    <span className="mt-1.5 block space-y-1">
      {found.map((notice) => <Line key={notice.kind}>{credentialLine(notice, { madeAt, inUse }, Date.now())}</Line>)}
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
        <p key={notice.kind} role="alert" className="rounded-md border border-destructive px-4 py-2.5"><Line>{sessionLine(notice)}</Line></p>
      ))}
      {service.length > 0 && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle>Service warnings</CardTitle>
            <CardDescription>{SERVICE_EXPLANATION}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {service.map((notice) => <p key={`${notice.label} ${notice.kind}`}><Line>{serviceLine(notice)}</Line></p>)}
          </CardContent>
        </Card>
      )}
    </>
  );
}
