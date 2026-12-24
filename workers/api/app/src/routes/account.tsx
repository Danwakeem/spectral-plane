import { ImageIcon, LogOutIcon, PlusIcon, ShieldCheckIcon, UnlinkIcon } from "lucide-react";
import { useFetcher, useLoaderData, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { ConfirmButton, ListRow, Said, type Outcome } from "@/components/list-row";
import { DomainCard } from "@/components/domain-card";
import { accountResult, dismiss } from "@/components/notices";
import { SignOut } from "@/components/top-bar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  getAccount,
  getDomain,
  leave,
  removePicture,
  removeWay,
  saveName,
  setMatching,
  setNewPages,
  pictureFrom,
  type AccountData,
  type Change,
  type DomainLoad,
  type SessionData,
} from "@/lib/api";

interface Data {
  account: AccountData;
  /** What the server-rendered "Add a way" said when it brought the person back (`?done=`), or null. */
  came: Outcome | null;
  /** The person's own space's domain (T-0260). */
  domain: DomainLoad;
}

export async function loader({ request }: LoaderFunctionArgs): Promise<Data> {
  const search = new URL(request.url).searchParams;
  const [account, domain] = await Promise.all([getAccount(), getDomain(null)]);
  return { account, came: accountResult(search.get("done"), search.get("p")), domain };
}

const HOW = { first: "Made this account", link: "Added by you", email: "Added because its address matched" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Words for a refusal that has none of its own: fixed, chosen by the code. */
const NOT_DONE = "Nothing was changed. Please try again.";

/** The core's own words for a name or a picture it refused (they never hold the request's text), else ours. */
const refused = (done: Extract<Change, { ok: false }>, fallback = NOT_DONE) => ({ ok: false, message: done.message ?? fallback });

export async function action({ request }: ActionFunctionArgs): Promise<Outcome> {
  const form = await request.formData();
  const csrf = String(form.get("csrf") ?? "");
  const provider = String(form.get("provider") ?? "");
  switch (form.get("intent")) {
    case "name": {
      const done = await saveName(csrf, String(form.get("name") ?? ""));
      if (!done.ok) return refused(done, "Nothing was saved. Please try again.");
      return {
        ok: true,
        message: done.body.name === null ? "Your name was removed. The app shows the name you signed in with again, and comments say “You”." : "Your name was saved. Comments and the top of each page now use it.",
      };
    }
    case "picture": {
      const done = await pictureFrom(csrf, provider);
      return done.ok ? { ok: true, message: "Your picture was saved. It shows here and beside your comments in the chat view." } : refused(done);
    }
    case "picture-remove": {
      const done = await removePicture(csrf);
      return done.ok ? { ok: true, message: "Your picture was removed, and its file deleted. Your initial shows instead." } : refused(done);
    }
    case "way-remove": {
      const done = await removeWay(csrf, provider);
      if (!done.ok) return refused(done);
      if (done.body.signedOut === true) return await leave();
      switch (done.body.outcome) {
        case "removed":
          return { ok: true, message: "The way was removed. It no longer signs in to this account, and your other sessions were ended." };
        case "last":
          return { ok: false, message: "Nothing was removed: that is the only way you can sign in." };
        case "house":
          return { ok: false, message: "Nothing was removed: this way cannot be removed from this account." };
        case "held":
          return { ok: false, message: "Nothing was removed: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to remove it, or wait." };
        default:
          return { ok: false, message: "Nothing was changed: that way is not one of yours." };
      }
    }
    case "new-pages": {
      const to = form.get("newPages") === "public" ? "public" : "restricted";
      const done = await setNewPages(csrf, to);
      if (!done.ok) return refused(done);
      return { ok: true, message: to === "public" ? "New pages will be public: anyone with a page's link can see it." : "New pages will be private: they open only in the app, for you." };
    }
    case "matching": {
      const done = await setMatching(csrf, form.get("on") === "1");
      if (!done.ok) return refused(done);
      if (done.body.held === true) return { ok: false, message: "Nothing was changed: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it, so it cannot turn matching on yet." };
      if (done.body.locked === true) return { ok: false, message: "Matching stays off: a way that was added because its address matched was removed from this account, and that cannot be undone." };
      return {
        ok: true,
        message: done.body.matching === true ? "New sign-ins that have your verified address will be added to this account." : "New sign-ins that have your verified address will not be added to this account.",
      };
    }
    case "dismiss":
      return await dismiss(csrf, provider);
    default:
      return { ok: false, message: NOT_DONE };
  }
}

const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

export function Component() {
  const { account, came, domain } = useLoaderData() as Data;
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const busy = fetcher.state !== "idle";
  const send = (fields: Record<string, string>) => void fetcher.submit({ csrf: session.csrf, ...fields }, { method: "post" });
  const shown = account.displayName ?? account.signInName;
  const sources = account.ways.filter((way) => way.hasPicture);

  return (
    <div className="space-y-6">
      <div className="sky relative">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">How you look and how you sign in. Each way opens this same account, with the same pages, keys and agents.</p>
      </div>

      {/* Not while the account is read again after a change: the words and the lists they speak of are drawn together (T-0258). */}
      <Said outcome={fetcher.state === "loading" ? undefined : (fetcher.data ?? came ?? undefined)} />

      {account.notice !== null && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-64 text-sm">
              {account.notice.label} was added to this account on {day(account.notice.at)} because its address matched.{" "}
              {account.notice.present ? "Not you? Remove it under Ways to sign in below." : "It has since been removed. Not you? Check the ways below."}
            </p>
            <Button variant="outline" size="sm" className="max-md:h-10" disabled={busy} onClick={() => send({ intent: "dismiss", provider: account.notice!.provider })}>Dismiss</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Your profile</CardTitle>
          <CardDescription>Shown in the corner of every screen and beside your comments in the chat view. Never on your published pages, and agents never get it.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <Avatar className="size-20">
            {account.picture !== null && <AvatarImage src={account.picture.url} alt="Your picture" />}
            <AvatarFallback className="text-2xl">{initial(shown)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 space-y-5">
            {/* Reset by changing the key when the saved name changes, never by an effect. */}
            <fetcher.Form method="post" key={account.displayName ?? ""} className="space-y-2">
              <input type="hidden" name="csrf" value={session.csrf} />
              <input type="hidden" name="intent" value="name" />
              <Label htmlFor="display-name">Display name</Label>
              <div className="flex flex-wrap gap-2">
                <Input id="display-name" name="name" defaultValue={shown} autoComplete="nickname" className="max-w-xs max-md:h-10" />
                <Button type="submit" disabled={busy} className="max-md:h-10">Save</Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {account.displayName === null
                  ? "You have not chosen a name. The field holds the name you signed in with: Save to use it, or type another."
                  : "Empty the field and Save to go back to the name you signed in with."}
              </p>
            </fetcher.Form>
            <div className="space-y-2">
              <Label>Picture</Label>
              <div className="flex flex-wrap gap-2">
                {sources.map((way) => (
                  <Button key={way.provider} variant="outline" size="sm" className="max-md:h-10" disabled={busy} onClick={() => send({ intent: "picture", provider: way.provider })}>
                    <ImageIcon />Use the picture from {way.label}
                  </Button>
                ))}
                {account.picture !== null && (
                  <Button variant="ghost" size="sm" className="max-md:h-10" disabled={busy} onClick={() => send({ intent: "picture-remove" })}>Remove picture</Button>
                )}
              </div>
              {account.picture === null && sources.length === 0 && (
                <p className="text-xs text-muted-foreground">Sign in again with GitHub or Google to be offered its picture. Until then your initial shows.</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ways to sign in</CardTitle>
          <CardDescription>Add a second one so losing access to one never locks you out.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Separator />
          <ul className="divide-y">
            {account.ways.map((way) => (
              <ListRow
                key={way.provider}
                icon={<ShieldCheckIcon className="size-4" />}
                title={way.label}
                badge={<Badge variant="outline">{HOW[way.how]}</Badge>}
                meta={
                  <>
                    Called {way.name} when you last signed in with it. Added {day(way.addedAt)}.
                    {way.holdUntil !== null && <> This session cannot remove it before {day(way.holdUntil)}, because a way was added to this account because its address matched and you did not sign in with a way that was here before it.</>}
                  </>
                }
                action={
                  way.removable ? (
                    <ConfirmButton
                      label="Remove"
                      icon={<UnlinkIcon />}
                      title={`Remove ${way.label}?`}
                      description="It no longer signs in to this account, and your other sessions are ended."
                      confirm="Remove"
                      disabled={busy}
                      onConfirm={() => send({ intent: "way-remove", provider: way.provider })}
                    />
                  ) : undefined
                }
              />
            ))}
          </ul>
        </CardContent>
        {account.ways.length < 2 && <CardFooter className="border-t text-xs text-muted-foreground">You can’t remove your only way to sign in.</CardFooter>}
        <CardFooter className="flex-wrap gap-2 border-t">
          {account.add.length === 0 ? (
            <p className="text-sm text-muted-foreground">There is no other way to add right now.</p>
          ) : (
            account.add.map((way) => (
              // A plain form post to today's route: it starts a sign-in at the provider, which stays server-rendered.
              <form key={way.provider} method="post" action={`/account/add/${way.provider}`}>
                <input type="hidden" name="csrf" value={session.csrf} />
                <Button type="submit" variant="outline" size="sm" className="max-md:h-10"><PlusIcon />Add {way.label}</Button>
              </form>
            ))
          )}
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>New pages</CardTitle>
          <CardDescription>
            Who can see a page your agents publish from now on: <strong>{account.newPages === "public" ? "Anyone with the link (public)" : "Only people with access"}</strong>. A private page opens only in this app and in the chat view, never at a public link; you can make any page public from its card. Pages with saved state need “Anyone with the link”, because a private page cannot save or read state. Pages you already have do not change.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <div role="radiogroup" aria-label="Who can see new pages" className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1">
            {([["restricted", "Only people with access"], ["public", "Anyone with the link"]] as const).map(([value, label]) => (
              <label
                key={value}
                className="relative inline-flex min-h-8 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground has-[:checked]:bg-background has-[:checked]:text-foreground has-[:checked]:shadow-sm has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 max-md:min-h-10"
              >
                <input type="radio" name="new-pages" value={value} className="absolute inset-0 m-0 size-full cursor-pointer appearance-none opacity-0" checked={account.newPages === value} onChange={() => { if (!busy) send({ intent: "new-pages", newPages: value }); }} />
                {label}
              </label>
            ))}
          </div>
        </CardFooter>
      </Card>

      <DomainCard load={domain} space={null} csrf={session.csrf} />

      <Card>
        <CardHeader>
          <CardTitle>Sign-ins that have your verified address</CardTitle>
          <CardDescription>
            Add new sign-ins that have my verified address: <strong>{account.matching ? "On" : "Off"}</strong>. When it is on, a new sign-in whose verified address is the same as one of yours, and whose provider runs that mailbox, is asked “Is this your account?” and is added to this account only if the person says yes.
            {account.matchingLocked && " A way that was added like this was removed, so this stays off and cannot be turned on again."}
          </CardDescription>
        </CardHeader>
        {!account.matchingLocked && (
          <CardFooter>
            <Button variant="outline" size="sm" className="max-md:h-10" disabled={busy} onClick={() => send({ intent: "matching", on: account.matching ? "0" : "1" })}>
              {account.matching ? "Turn off" : "Turn on"}
            </Button>
          </CardFooter>
        )}
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Signed in as {shown}.</p>
          <SignOut session={session}>
            <Button type="submit" variant="outline" size="sm" className="max-md:h-10"><LogOutIcon />Sign out</Button>
          </SignOut>
        </CardContent>
      </Card>
    </div>
  );
}
