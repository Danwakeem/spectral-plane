import { Outlet, useLoaderData, useMatches, useRouteError, isRouteErrorResponse } from "react-router";
import { TopBar } from "@/components/top-bar";
import { getSession, type SessionData } from "@/lib/api";

export const loader = () => getSession();

export function Component() {
  const session = useLoaderData() as SessionData;
  // A screen that carries its own toolbar and fills the window (the page view, T-0180) is drawn without the bar and the padded column.
  const bare = useMatches().some((match) => (match.handle as { bare?: boolean } | undefined)?.bare === true);
  if (bare) return <Outlet />;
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
