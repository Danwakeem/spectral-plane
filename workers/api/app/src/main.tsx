import "@/lib/appearance";
import "./app.css";
import { setNonce } from "get-nonce";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import * as access from "./routes/access";
import * as account from "./routes/account";
import * as assistant from "./routes/assistant";
import * as browse from "./routes/browse";
import * as domain from "./routes/domain";
import * as layout from "./routes/layout";
import * as pageComments from "./routes/page-comments";
import * as pages from "./routes/pages";
import * as spaceManage from "./routes/space-manage";

// The shell carries a fresh nonce for this one answer. Radix's scroll lock adds a <style> element when a sheet or a modal menu
// opens; with the nonce the policy admits it, and admits nothing else (R-0018 §5.1).
setNonce(document.querySelector('meta[name="style-nonce"]')?.getAttribute("content") ?? "");

const router = createBrowserRouter(
  [
    {
      id: "root",
      path: "/",
      // One bundle, no lazy chunks: a tab that is open when a deploy is rolled back must never ask for a file that is gone (R-0018 §4.6).
      loader: layout.loader,
      Component: layout.Component,
      ErrorBoundary: layout.ErrorBoundary,
      HydrateFallback: layout.Loading,
      children: [
        { path: "pages", loader: pages.loader, action: pages.action, Component: pages.Component },
        { path: "spaces/:spaceId", loader: spaceManage.loader, Component: spaceManage.Component },
        { path: "browse", loader: browse.loader, action: browse.action, Component: browse.Component },
        { path: "pages/:artifactId", handle: { bare: true }, loader: pageComments.loader, action: pageComments.action, Component: pageComments.Component },
        // One route for both addresses, so that the screen stays mounted as a chat is opened.
        { path: "assistant/:chatId?", handle: { fill: true }, loader: assistant.loader, action: assistant.action, Component: assistant.Component },
        { path: "access", loader: access.loader, action: access.action, Component: access.Component },
        { path: "account", loader: account.loader, action: account.action, Component: account.Component },
        // No screen and no address of its own: the domain card on the Account page and in a space's settings sends its changes here (T-0260).
        { path: "domain", action: domain.action },
      ],
    },
  ],
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
