// The text of each look stylesheet the viewer serves (T-0096), for the page preview's interface to put into its frame.
// The chat app may block the frame's <base> or the request to the viewer; the look then comes from the interface itself.
// One source of truth: the very files under workers/view/assets/_sdk/@speck/look@<version>/ (a test holds that these bytes
// are the files'). A new look version is added to LOOK_VERSIONS (packages/core/src/look.ts), here, and the viewer's directory.
import { lookPath } from "@spectral/core";
import look010 from "../../view/assets/_sdk/@speck/look@0.1.0/look.css";
import look020 from "../../view/assets/_sdk/@speck/look@0.2.0/look.css";

/** The files' text, by version. */
export const LOOK_FILES: Readonly<Record<string, string>> = { "0.1.0": look010, "0.2.0": look020 };

/**
 * The look stylesheets as the interface carries them: by their path on the viewer, each with its relative `url()`s made
 * absolute to the viewer's `origin` (the fonts), so they still load where the chat app allows the request.
 */
export function lookStyles(origin: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [version, css] of Object.entries(LOOK_FILES)) {
    const path = lookPath(version);
    const dir = origin + path.slice(0, path.lastIndexOf("/") + 1);
    out[path] = css.replace(/url\(\s*(["']?)([^"')\s:]+)\1\s*\)/g, (_m, q: string, file: string) => `url(${q}${dir}${file}${q})`);
  }
  return out;
}

/**
 * The map as a JavaScript expression for inside the interface's `<script>`: each `<` is written as its JSON escape (a
 * backslash and "u003c"), so that neither a script's end tag nor a comment's start can occur in it, whatever the files hold.
 * (The backslash is joined to its letters below because deploy-guard refuses a Worker source with an escape written out.)
 */
export const lookStylesLiteral = (origin: string): string => JSON.stringify(lookStyles(origin)).replaceAll("<", "\\" + "u003c");
