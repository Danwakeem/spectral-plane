// Every icon and logo the app draws (T-0090). Nothing in the app is drawn by hand: an interface icon comes from Lucide, a
// brand's mark comes from that brand's own file, and this is the only module that holds either. The markup is a closed
// set of constants chosen in code; nothing from a person, a key, an agent or a provider ever selects or becomes SVG.
// The policy is `default-src 'none'; style-src 'self'`, so the icons are inline SVG: no font, no file, no `style=`,
// no `<use>`, no `<image>`, no `<foreignObject>`. Colour comes from `currentColor`; size comes from a class in
// /app.css (app-style.ts). How to add one: workers/api/DESIGN.md, "Icons and logos".
//
// Lucide, version 1.91.0 (npm package lucide-static, https://lucide.dev), ISC licence. The shapes below are the
// elements inside each icon's <svg>, copied unchanged from icons/<name>.svg of that package; `icon()` adds the wrapper
// with Lucide's own attributes (24 x 24 box, stroke currentColor, width 2, round caps and joins) and drops its
// width and height, which a class sets. Licence notice, as Lucide's licence asks:
//
//   ISC License. Copyright (c) 2026 Lucide Icons and Contributors. Permission to use, copy, modify, and/or distribute
//   this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and
//   this permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL
//   WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO
//   EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
//   WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
//   TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
//
// external-link and log-out derive from the Feather project, under the MIT licence: Copyright (c) 2013-present Cole
// Bemis. Permission is hereby granted, free of charge, to any person obtaining a copy of the Software and associated
// documentation files, to deal in the Software without restriction, including without limitation the rights to use,
// copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to the conditions
// that the above copyright notice and this permission notice shall be included in all copies or substantial portions
// of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. (The full text
// is in the LICENSE file of lucide-static.)
export const LUCIDE_VERSION = "1.91.0";

const LUCIDE = {
  "external-link": '<path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />',
  "eye-off":
    '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49" /><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" /><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" /><path d="m2 2 20 20" />',
  "undo-2": '<path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />',
  "key-round":
    '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
  ban: '<circle cx="12" cy="12" r="10" /><path d="M4.929 4.929 19.07 19.071" />',
  "log-out": '<path d="m16 17 5-5-5-5" /><path d="M21 12H9" /><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />',
  "circle-check": '<circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" />',
  "circle-alert": '<circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" />',
  plus: '<path d="M5 12h14" /><path d="M12 5v14" />',
  unlink:
    '<path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" /><path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" /><path d="M17 20v2" /><path d="M2 7h2" /><path d="M20 17h2" /><path d="M7 2v2" />',
  bot: '<path d="M12 8V4H8" /><rect width="16" height="12" x="4" y="8" rx="2" /><path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" />',
} as const;

export type IconName = keyof typeof LUCIDE;
export const ICON_NAMES = Object.keys(LUCIDE) as IconName[];

/** An interface icon, decorative: it sits beside words, which carry the meaning. Sized by `.icon` in /app.css. */
export const icon = (name: IconName): string =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${LUCIDE[name]}</svg>`;

// The brands' own marks, each on that brand's own sign-in button and nowhere else (a mark must not make a button
// say it leads somewhere it does not). Not redrawn, not recoloured, not distorted (T-0090 result.md has the sources).
//
// Google's "G": from Google's own HTML button configurator on https://developers.google.com/identity/branding-guidelines
// ("Generate HTML Button Element"), the four paths of its 48 x 48 icon in the standard colours, with its invisible
// `fill="none"` frame; only the `style="display: block;"` it puts on the <svg> is gone (a class does that, since no page
// has a `style=` attribute). Drawn at 20 x 20, as that configurator's CSS does, on a button Google's colours apply to.
export const GOOGLE_G =
  '<svg class="mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/><path fill="none" d="M0 0h48v48H0z"/></svg>';

// GitHub's Invertocat: the path of GitHub_Invertocat_White.svg and GitHub_Invertocat_Black.svg from GitHub's own
// download (https://brand.github.com/GitHub_Logos.zip, linked from https://brand.github.com/foundations/logo), the
// two colours GitHub allows, white and black. Each file wraps the one path in a <g> clipped to its own 98 x 96 box,
// which clips nothing; the wrapper is not kept (it would need an id). The button is dark in light mode and light in
// dark mode, so the white mark shows in light mode and the black one in dark mode (`.mark-light`, `.mark-dark`).
const INVERTOCAT_PATH =
  "M41.4395 69.3848C28.8066 67.8535 19.9062 58.7617 19.9062 46.9902C19.9062 42.2051 21.6289 37.0371 24.5 33.5918C23.2559 30.4336 23.4473 23.7344 24.8828 20.959C28.7109 20.4805 33.8789 22.4902 36.9414 25.2656C40.5781 24.1172 44.4062 23.543 49.0957 23.543C53.7852 23.543 57.6133 24.1172 61.0586 25.1699C64.0254 22.4902 69.2891 20.4805 73.1172 20.959C74.457 23.543 74.6484 30.2422 73.4043 33.4961C76.4668 37.1328 78.0937 42.0137 78.0937 46.9902C78.0937 58.7617 69.1934 67.6621 56.3691 69.2891C59.623 71.3945 61.8242 75.9883 61.8242 81.252L61.8242 91.2051C61.8242 94.0762 64.2168 95.7031 67.0879 94.5547C84.4102 87.9512 98 70.6289 98 49.1914C98 22.1074 75.9883 6.69539e-07 48.9043 4.309e-07C21.8203 1.92261e-07 -1.9479e-07 22.1074 -4.3343e-07 49.1914C-6.20631e-07 70.4375 13.4941 88.0469 31.6777 94.6504C34.2617 95.6074 36.75 93.8848 36.75 91.3008L36.75 83.6445C35.4102 84.2188 33.6875 84.6016 32.1562 84.6016C25.8398 84.6016 22.1074 81.1563 19.4277 74.7441C18.375 72.1602 17.2266 70.6289 15.0254 70.3418C13.877 70.2461 13.4941 69.7676 13.4941 69.1934C13.4941 68.0449 15.4082 67.1836 17.3223 67.1836C20.0977 67.1836 22.4902 68.9063 24.9785 72.4473C26.8926 75.2227 28.9023 76.4668 31.2949 76.4668C33.6875 76.4668 35.2187 75.6055 37.4199 73.4043C39.0469 71.7773 40.291 70.3418 41.4395 69.3848Z";
const invertocat = (cls: string, fill: "white" | "black") =>
  `<svg class="mark ${cls}" viewBox="0 0 98 96" aria-hidden="true" focusable="false"><path d="${INVERTOCAT_PATH}" fill="${fill}"/></svg>`;
export const GITHUB_MARK = invertocat("mark-light", "white") + invertocat("mark-dark", "black");
