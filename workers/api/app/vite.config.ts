import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The browser bundle only. `wrangler deploy` still bundles the Worker itself and uploads `app-dist` as Static Assets (R-0018 §3.2, §4).
export default defineConfig({
  root: here("."),
  // The Worker serves the files at /_app/assets/…; the shell it writes names them from this build's manifest.
  base: "/_app/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": here("./src") } },
  build: {
    outDir: here("../app-dist"),
    emptyOutDir: true,
    manifest: true,
    sourcemap: false,
    // Nothing becomes a data: address: the policy allows images and fonts from our own origin only.
    assetsInlineLimit: 0,
    target: "es2023",
  },
  // `npm run dev` (wrangler dev) on 8787: the screens call /_api/ and send sign-out and account links to the Worker.
  server: { proxy: { "/_api": "http://127.0.0.1:8787", "/account": "http://127.0.0.1:8787", "/auth": "http://127.0.0.1:8787" } },
});
