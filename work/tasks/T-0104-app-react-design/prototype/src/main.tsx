import "./index.css";
import { setNonce } from "get-nonce";
setNonce(document.querySelector<HTMLMetaElement>("meta[name=style-nonce]")?.content ?? "");
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider, useLoaderData } from "react-router";
import { DropdownMenu, Dialog } from "radix-ui";
import { Menu, MoreHorizontal, Archive } from "lucide-react";

type Page = { artifactId: string; title: string; openUrl: string | null };
async function loader(): Promise<Page[]> {
  return [{ artifactId: "a1", title: '<img src=x onerror=alert(1)> "Q3 plan"', openUrl: "https://speck.page/a/abc" }];
}
function Pages() {
  const pages = useLoaderData() as Page[];
  return (
    <div className="p-4">
      <Dialog.Root>
        <Dialog.Trigger aria-label="Open menu" className="md:hidden"><Menu /></Dialog.Trigger>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 bg-black/50" /><Dialog.Content className="fixed left-0 top-0 h-full w-72 bg-background p-4 data-[state=open]:animate-in data-[state=open]:slide-in-from-left"><Dialog.Title>Menu</Dialog.Title><a href="/pages">Pages</a></Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      <div className="grid gap-4 sm:grid-cols-2">
        {pages.map((p) => (
          <div key={p.artifactId} className="relative rounded-xl border bg-card">
            <img src={`/api/pages/${p.artifactId}/preview`} alt="" className="aspect-[1200/630] w-full object-cover object-top" />
            <h2 className="p-4"><a href={p.openUrl ?? undefined} target="_blank" rel="noopener noreferrer" className="after:absolute after:inset-0">{p.title}</a></h2>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger aria-label={`Actions for ${p.title}`} className="relative z-10"><MoreHorizontal /></DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content className="rounded-md border bg-background p-1"><DropdownMenu.Item onSelect={() => {}}><Archive /> Archive</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        ))}
      </div>
    </div>
  );
}
const router = createBrowserRouter([{ path: "/pages", loader, Component: Pages }]);
createRoot(document.getElementById("root")!).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
