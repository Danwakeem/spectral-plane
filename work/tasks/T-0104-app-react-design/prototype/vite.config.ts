import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({ plugins: [react(), tailwindcss()], base: "/_app/", build: { outDir: "dist", assetsDir: "assets", modulePreload: { polyfill: false }, cssCodeSplit: false } });
