import { useLocation } from "react-router";
import { Brand } from "@/components/top-bar";
import { cn } from "@/lib/utils";

// The app's frame as grey shapes (T-0125), shown while the router's first answers come. The same shapes, sizes and colours as the skeleton the
// Worker writes into the shell and into the pages that wait (workers/api/src/skeleton.ts, SKELETON_CSS in app-style.ts), so that nothing
// moves when one takes over from the other. The sizes are those of top-bar.tsx and routes/pages.tsx.

function Block({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-muted motion-reduce:animate-none", className)} />;
}

function Bar() {
  return (
    <header className="sticky top-0 z-30 bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Block className="-ml-2 size-10 rounded-[1.25rem] border-[0.75rem] border-transparent bg-clip-padding md:hidden" />
        <div className="mx-auto md:mx-0 md:mr-4"><Brand /></div>
        <div className="hidden items-center gap-1 md:flex">
          <Block className="h-8 w-[4.125rem]" />
          <Block className="h-8 w-[4.625rem]" />
        </div>
        <div className="ml-auto flex items-center gap-1 max-md:absolute max-md:right-3">
          <Block className="size-10 rounded-[1.25rem] border-[0.75rem] border-transparent bg-clip-padding md:size-9 md:border-[0.625rem]" />
          <Block className="hidden size-9 rounded-full border-2 border-transparent bg-clip-padding md:block" />
        </div>
      </div>
    </header>
  );
}

const CARDS = [0, 1, 2, 3, 4, 5];

function PagesShapes() {
  return (
    <>
      <Block className="mt-1 h-7 w-28" />
      <Block className="mt-[0.6875rem] mb-[2.1875rem] h-3.5 w-[min(21rem,100%)]" />
      <div className="mb-6 flex max-w-xl gap-2">
        <Block className="h-10 flex-1 md:h-9" />
        <Block className="h-10 w-20 md:h-9" />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Block className="h-12 w-51 md:h-9" />
        <Block className="h-10 w-[7.6875rem] md:h-9" />
      </div>
      <Block className="mb-7 h-11 w-16 md:h-9" />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((n) => (
          <div key={n} className={cn("overflow-hidden rounded-xl border bg-card", n >= 3 && "max-sm:hidden")}>
            <Block className="aspect-[1200/630] rounded-none border-b" />
            <div className="flex flex-col p-4">
              <Block className="my-[0.2275rem] h-3 w-[65%]" />
              <Block className="mt-[0.5625rem] mb-[0.1875rem] h-2.5 w-[45%]" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function PlainShapes() {
  return (
    <>
      <Block className="mt-1 h-7 w-28" />
      <Block className="mt-[0.6875rem] mb-[2.1875rem] h-3.5 w-[min(21rem,100%)]" />
      {[0, 1, 2].map((n) => <Block key={n} className="mb-5 h-24 rounded-xl" />)}
    </>
  );
}

/** The Pages screen's shapes for `/` and `/pages`, a neutral set for every other screen; chosen from the address alone. */
export function AppSkeleton() {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-background text-foreground" aria-busy="true">
      <p role="status" className="sr-only">Loading</p>
      <div aria-hidden="true">
        <Bar />
        <main className="mx-auto flex max-w-6xl flex-col px-4 py-8 sm:px-6">{pathname === "/" || pathname === "/pages" ? <PagesShapes /> : <PlainShapes />}</main>
      </div>
    </div>
  );
}
