import { PlusIcon } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { dismissNotice, type LandingData } from "@/lib/api";
import type { Outcome } from "@/components/list-row";

const day = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The words of a way's notice, as on every screen: fixed, with the provider's name from the server's own table. */
export function WayNoticeWords({ notice }: { notice: NonNullable<LandingData["notice"]> }) {
  return (
    <>
      {notice.label} was added to this account on {day(notice.at)} because its address matched.{" "}
      {notice.present ? (
        <>Not you? Remove it on <Link className="underline" to="/account">Account</Link>.</>
      ) : (
        <>It has since been removed. Not you? Check the ways on <Link className="underline" to="/account">Account</Link>.</>
      )}
    </>
  );
}

/**
 * What a screen says to a person who has just signed in or whose account was joined by address (A5, T-0091): after a Yes, that the way now
 * opens this account; rule 4's offer, which leads through the same add flow (a plain form post, as on Account); and the notice with Dismiss.
 */
export function Notices({ landing, csrf, busy, onDismiss }: { landing: LandingData | null; csrf: string; busy: boolean; onDismiss: (provider: string) => void }) {
  if (landing === null) return null;
  const { joined, offer, notice } = landing;
  if (joined === null && offer === null && notice === null) return null;
  return (
    <div className="space-y-3">
      {joined !== null && (
        <Card>
          <CardContent>
            <p className="text-sm">
              {joined.label} now signs in to this account too, with the same pages and keys as your {joined.others.join(" and ")} sign-in. You can remove it on <Link className="underline" to="/account">Account</Link>.
            </p>
          </CardContent>
        </Card>
      )}
      {offer !== null && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-64 text-sm">
              Another account here has the same address and signs in with {offer.label}. If both are you, sign in with {offer.label} to make them one.
            </p>
            <form method="post" action={`/account/add/${offer.provider}`}>
              <input type="hidden" name="csrf" value={csrf} />
              <Button type="submit" variant="outline" size="sm" className="max-md:h-10"><PlusIcon />Add {offer.label}</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {notice !== null && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-64 text-sm"><WayNoticeWords notice={notice} /></p>
            <Button variant="outline" size="sm" className="max-md:h-10" disabled={busy} onClick={() => onDismiss(notice.provider)}>Dismiss</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** The change a Dismiss makes, the same on every screen. */
export async function dismiss(csrf: string, provider: string): Promise<Outcome> {
  const done = await dismissNotice(csrf, provider);
  return done.ok ? { ok: true, message: "The notice was dismissed." } : { ok: false, message: "Nothing was changed: this session may not dismiss that notice." };
}

/**
 * Where a server-rendered step leaves a person: `?done=` on Account after "Add a way" (R-0012 §4), and on Access after Make a key could not
 * make one. Only these words, chosen by a fixed key; the one thing taken from the address besides the key is a provider's name, from a fixed table.
 */
const PROVIDERS: Record<string, string> = { github: "GitHub", google: "Google" };
export function accountResult(done: string | null, p: string | null): Outcome | null {
  const label = p !== null && Object.hasOwn(PROVIDERS, p) ? PROVIDERS[p]! : null;
  const named = label ?? "That";
  switch (done) {
    case "added":
      return { ok: true, message: `${named} was added. You can now sign in with it too, and it opens this account.` };
    case "absorbed":
      return { ok: true, message: `${named} was added. It had an account of its own with nothing in it, which is now part of this one.` };
    case "already":
      return { ok: true, message: `${named} is already one of the ways you sign in here.` };
    case "refused":
      return { ok: false, message: label !== null ? `That ${label} account already signs in to a different account here.` : "That account already signs in to a different account here." };
    case "has":
      return { ok: false, message: `This account already has a ${named} way to sign in, so no second one was added. Remove it first to add another.` };
    case "add-failed":
      return { ok: false, message: "Nothing was added: the sign-in did not complete, or it was not started from this page. Please try again from Add." };
    case "add-unreachable":
      return { ok: false, message: `${named} did not answer. Nothing was added. Please try again in a moment.` };
    case "add-unavailable":
      return { ok: false, message: "Nothing was added: this account could not be checked just now. Please try again in a moment." };
    default:
      return null;
  }
}

export function accessResult(done: string | null): Outcome | null {
  switch (done) {
    case "full":
      return { ok: false, message: "You already have 5 keys in use. Revoke one first, then make another." };
    case "name":
      return { ok: false, message: "Nothing was made: a key's name is 1 to 64 letters, digits, spaces or punctuation (no accents or emoji)." };
    case "held":
      return { ok: false, message: "Nothing was made: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to make a key, or wait." };
    default:
      return null;
  }
}
