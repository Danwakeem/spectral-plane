import { Outlet, useLoaderData, useMatches, useRouteError, isRouteErrorResponse } from "react-router";
import { TopBar } from "@/components/top-bar";
import { getSession, type SessionData } from "@/lib/api";

export const loader = () => getSession();

export function Component() {
  const session = useLoaderData() as SessionData;
  // A screen that carries its own toolbar and fills the window (the page view, T-0180) is drawn without the bar and the padded column.
  const matches = useMatches();
  const has = (key: "bare" | "fill") => matches.some((match) => (match.handle as Partial<Record<typeof key, boolean>> | undefined)?.[key] === true);
  if (has("bare")) return <Outlet />;
  // A screen that fits the window under the bar (the assistant, T-0267): the shell is the window's height and the page never scrolls,
  // so what is longer than its place scrolls inside the screen. `dvh` follows a phone browser's bars as they come and go.
  if (has("fill")) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <TopBar session={session} />
        <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 md:py-8">
          <Outlet />
        </main>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopBar session={session} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

/** A list that could not be loaded: fixed words, never the server's. */
export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : 0;
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="font-heading text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted-foreground">{status === 404 ? "There is nothing at this address." : status === 429 ? "Too many requests at once. Wait a minute, then reload." : "The page could not be loaded. Please try again."}</p>
      <p className="mt-4 text-sm"><a className="underline" href="/pages">Back to Pages</a></p>
    </main>
  );
}

/** Shown while the first answers come: the skeleton of the screen (T-0125), the same shapes as the page that waits and the shell's own. */
export { AppSkeleton as Loading } from "@/components/skeleton";
