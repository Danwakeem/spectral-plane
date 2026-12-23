/**
 * The skeleton (T-0125): the frame of the app's Pages screen as grey shapes, for the pages that wait and for the shell before its script has run
 * (app-react.ts adds it in a nonce'd <style>). Sizes are the app's own, in rem (a column of flex items, so that margins add up as they do in the app's Tabs), from top-bar.tsx and routes/pages.tsx: the nav bar is 3.5rem tall
 * in a 72rem column, padding 1rem (1.5rem from 40rem), the burger and the phone layout under 48rem, the grid of 1, 2 and 3 columns at 40rem
 * and 64rem. Colours are the app's soft theme (app/src/app.css), light and dark from the device. No script and no inline style.
 */
export const SKELETON_CSS = `.sk-shell { --background: #faf7ff; --foreground: #1b1736; --card: #ffffff; --muted: #efe8fb; --muted-foreground: #5f4f8a; --border: #ddd0f5; --primary: #664a9b; --primary-foreground: #ffffff; --ring: #7854ae; }
@media (prefers-color-scheme: dark) { :root:not([data-mode="light"]) .sk-shell { --background: #100f25; --foreground: #f4eefc; --card: #1b1736; --muted: #291d45; --muted-foreground: #b4a3d9; --border: #3a3160; --primary: #d89cfa; --primary-foreground: #100f25; --ring: #bd80ee; } }
:root[data-mode="dark"] .sk-shell { --background: #100f25; --foreground: #f4eefc; --card: #1b1736; --muted: #291d45; --muted-foreground: #b4a3d9; --border: #3a3160; --primary: #d89cfa; --primary-foreground: #100f25; --ring: #bd80ee; }
:root:has(.sk-shell) { color-scheme: light; --background: #faf7ff; --foreground: #1b1736; --card: #ffffff; --muted: #efe8fb; --muted-foreground: #5f4f8a; --border: #ddd0f5; --primary: #664a9b; --primary-foreground: #ffffff; --ring: #7854ae; }
@media (prefers-color-scheme: dark) { :root:not([data-mode="light"]):has(.sk-shell) { color-scheme: dark; --background: #100f25; --foreground: #f4eefc; --card: #1b1736; --muted: #291d45; --muted-foreground: #b4a3d9; --border: #3a3160; --primary: #d89cfa; --primary-foreground: #100f25; --ring: #bd80ee; } }
:root[data-mode="dark"]:has(.sk-shell) { color-scheme: dark; --background: #100f25; --foreground: #f4eefc; --card: #1b1736; --muted: #291d45; --muted-foreground: #b4a3d9; --border: #3a3160; --primary: #d89cfa; --primary-foreground: #100f25; --ring: #bd80ee; }
html:has(.sk-shell) { background: var(--background); overscroll-behavior-x: none; }
body:has(.sk-shell) { margin: 0; padding: 0; background: var(--background); overflow-x: clip; }
#root:has(> .sk-shell) { overflow-x: clip; }
.sk-shell { box-sizing: border-box; min-height: 100vh; background: var(--background); color: var(--foreground); font: 400 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
.sk-shell *, .sk-allow * { box-sizing: border-box; }
.vh { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; padding: 0; }
.sk-b { display: block; flex: none; background: var(--sk, var(--muted)); border-radius: 0.5rem; animation: sk-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
@keyframes sk-pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .sk-b { animation: none; } }
.sk-top { position: sticky; top: 0; z-index: 30; background: color-mix(in srgb, var(--background) 85%, transparent); }
.sk-bar { display: flex; align-items: center; gap: 0.5rem; height: 3.5rem; max-width: 72rem; margin: 0 auto; padding: 0 1rem; }
.sk-burger { width: 2.5rem; height: 2.5rem; margin-left: -0.5rem; border: 0.75rem solid transparent; border-radius: 1.25rem; background-clip: padding-box; }
.sk-brand { display: flex; align-items: center; gap: 0.625rem; margin: 0 auto; }
.sk-brand svg { display: block; height: 1.5rem; width: auto; image-rendering: pixelated; }
.sk-name { flex: none; width: 7.8rem; white-space: nowrap; font: 600 1.125rem/1 "Pixelify Sans", system-ui, sans-serif; letter-spacing: -0.025em; }
.sk-nav { display: none; align-items: center; gap: 0.25rem; }
.sk-link { width: 4.125rem; height: 2rem; }
.sk-link + .sk-link { width: 4.625rem; }
.sk-end { position: absolute; right: 0.75rem; display: flex; align-items: center; gap: 0.25rem; }
.sk-icon { width: 2.5rem; height: 2.5rem; border: 0.75rem solid transparent; border-radius: 1.25rem; background-clip: padding-box; }
.sk-round { display: none; border-width: 0.125rem; border-radius: 50%; }
.sk-main { display: flex; flex-direction: column; max-width: 72rem; margin: 0 auto; padding: 2rem 1rem; }
.sk-title { width: 7rem; height: 1.75rem; margin: 0.25rem 0 0; }
.sk-sub { width: min(21rem, 100%); height: 0.875rem; margin: 0.6875rem 0 2.1875rem; }
.sk-search { display: flex; gap: 0.5rem; max-width: 36rem; margin-bottom: 1.5rem; }
.sk-field { flex: 1; height: 2.5rem; }
.sk-btn { width: 5rem; height: 2.5rem; }
.sk-tabs { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; }
.sk-path { width: 4rem; height: 2.75rem; margin-bottom: 1.75rem; }
.sk-tablist { width: 12.75rem; height: 3rem; }
.sk-new { width: 7.6875rem; }
.sk-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
.sk-card { overflow: hidden; background: var(--card); border: 1px solid var(--border); border-radius: 0.875rem; }
.sk-card:nth-child(n+4) { display: none; }
.sk-img { aspect-ratio: 1200 / 630; border-radius: 0; border-bottom: 1px solid var(--border); }
.sk-body { display: flex; flex-direction: column; padding: 1rem; }
.sk-t { width: 65%; height: 0.75rem; margin: 0.2275rem 0; }
.sk-m { width: 45%; height: 0.625rem; margin: 0.5625rem 0 0.1875rem; }
.sk-slab { height: 6rem; margin-bottom: 1.25rem; border-radius: 0.875rem; }
.sk-allow { --sk: var(--border); }
.sk-sheet { max-width: 30rem; margin: 2.5rem auto; padding: 1.5rem; background: var(--card); border: 1px solid var(--border); border-radius: 0.875rem; }
body:has(.sk-sheet) { padding: 1rem; }
.sk-h { width: 60%; height: 1.25rem; margin: 0.375rem 0 0.875rem; }
.sk-line { height: 0.75rem; margin: 0.75rem 0; }
.sk-short { width: 70%; }
.sk-actions { display: flex; gap: 0.5rem; margin-top: 1.25rem; }
.sk-act { width: 5rem; height: 2.5rem; }
@media (min-width: 40rem) {
  .sk-bar, .sk-main { padding-left: 1.5rem; padding-right: 1.5rem; }
  .sk-card:nth-child(n+4) { display: block; }
  .sk-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sk-card:nth-child(n+7) { display: none; }
}
@media (min-width: 48rem) {
  .sk-burger { display: none; }
  .sk-brand { margin: 0 1rem 0 0; }
  .sk-nav { display: flex; }
  .sk-end { position: static; margin-left: auto; }
  .sk-icon { width: 2.25rem; height: 2.25rem; border-width: 0.625rem; }
  .sk-round { display: block; border-width: 0.125rem; }
  .sk-field, .sk-btn, .sk-new { height: 2.25rem; }
  .sk-tablist { height: 2.25rem; }
  .sk-path { height: 2.25rem; }
}
@media (min-width: 64rem) { .sk-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
`;

// The one style sheet of the app, served at /app.css (T-0086). The visual language of shadcn/ui's default neutral theme,
// written as plain CSS: tokens as custom properties, light and dark through `prefers-color-scheme`. The guideline is
// workers/api/DESIGN.md. No script, no font, no image and no file from another site: the policy is `style-src 'self'`.
// Colours that mean something (a badge, an alert) come from a closed set of classes chosen in code, never from data.
export const STYLE = `:root {
  color-scheme: light dark;
  --background: #fafafa;
  --foreground: #0a0a0a;
  --card: #ffffff;
  --card-foreground: #0a0a0a;
  --muted: #f5f5f5;
  --muted-foreground: #666666;
  --border: #e5e5e5;
  --input: #d4d4d4;
  --field: #8c8c8c;
  --ring: #737373;
  --primary: #171717;
  --primary-foreground: #fafafa;
  --secondary: #f5f5f5;
  --secondary-foreground: #171717;
  --destructive: #dc2626;
  --destructive-foreground: #ffffff;
  --destructive-text: #c81e1e;
  --radius: 0.625rem;
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.625rem;
  --radius-xl: 0.875rem;
  --font: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-mode="light"]) {
    --background: #0a0a0a;
    --foreground: #fafafa;
    --card: #171717;
    --card-foreground: #fafafa;
    --muted: #262626;
    --muted-foreground: #a3a3a3;
    --border: #2e2e2e;
    --input: #3a3a3a;
    --field: #6e6e6e;
    --ring: #a3a3a3;
    --primary: #e5e5e5;
    --primary-foreground: #171717;
    --secondary: #262626;
    --secondary-foreground: #fafafa;
    --destructive: #dc2626;
    --destructive-foreground: #ffffff;
    --destructive-text: #ff7b7b;
  }
}
:root[data-mode="dark"] {
  --background: #0a0a0a;
  --foreground: #fafafa;
  --card: #171717;
  --card-foreground: #fafafa;
  --muted: #262626;
  --muted-foreground: #a3a3a3;
  --border: #2e2e2e;
  --input: #3a3a3a;
  --field: #6e6e6e;
  --ring: #a3a3a3;
  --primary: #e5e5e5;
  --primary-foreground: #171717;
  --secondary: #262626;
  --secondary-foreground: #fafafa;
  --destructive: #dc2626;
  --destructive-foreground: #ffffff;
  --destructive-text: #ff7b7b;
}
:root[data-mode="light"] { color-scheme: light; }
:root[data-mode="dark"] { color-scheme: dark; }

* { box-sizing: border-box; border-color: var(--border); }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; padding: 1rem; background: var(--background); color: var(--foreground); font: 400 16px/1.5 var(--font); -webkit-font-smoothing: antialiased; }
main { display: block; max-width: 30rem; margin: 2.5rem auto; background: var(--card); color: var(--card-foreground); border: 1px solid var(--border); border-radius: var(--radius-xl); padding: 1.5rem; box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); }
main.medium { background: transparent; border: 0; box-shadow: none; padding: 0; margin: 1rem auto 3rem; }
main.medium { max-width: 46rem; }
h1 { margin: 0 0 0.5rem; font-size: 1.5rem; line-height: 2rem; font-weight: 600; letter-spacing: -0.025em; overflow-wrap: anywhere; }
h2 { margin: 2rem 0 0.5rem; font-size: 1.125rem; line-height: 1.75rem; font-weight: 600; letter-spacing: -0.015em; overflow-wrap: anywhere; }
p { margin: 0.5rem 0; }
h2 + p { color: var(--muted-foreground); }
strong { font-weight: 600; }
ol { padding-left: 1.25rem; }
li { margin: 0.25rem 0; }
a { color: var(--foreground); text-decoration: underline; text-underline-offset: 4px; }
a:hover { text-decoration-thickness: 2px; }
code { font: 0.875em var(--mono); background: var(--muted); border-radius: var(--radius-sm); padding: 0.125rem 0.375rem; overflow-wrap: anywhere; }
.note { color: var(--muted-foreground); font-size: 0.875rem; line-height: 1.25rem; }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }

/* Buttons: a bare button, or a link with class "button", is the default variant. Other variants are classes. */
.button, button { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 2.5rem; padding: 0.5rem 1rem; border: 1px solid transparent; border-radius: var(--radius-md); background: var(--primary); color: var(--primary-foreground); font: 500 0.875rem/1.25rem var(--font); text-decoration: none; white-space: nowrap; cursor: pointer; transition: background-color 0.15s, color 0.15s, border-color 0.15s; }
.button:hover, button:hover { background: color-mix(in srgb, var(--primary) 88%, transparent); text-decoration: none; }
.button.secondary, button.secondary { background: var(--secondary); color: var(--secondary-foreground); }
.button.secondary:hover, button.secondary:hover { background: color-mix(in srgb, var(--secondary) 80%, var(--foreground) 6%); }
.button.outline, button.outline { background: var(--card); color: var(--foreground); border-color: var(--input); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); }
.button.outline:hover, button.outline:hover { background: var(--muted); }
.button.ghost, button.ghost { background: transparent; color: var(--foreground); }
.button.ghost:hover, button.ghost:hover { background: var(--muted); }
.button.destructive, button.destructive { background: var(--destructive); color: var(--destructive-foreground); }
.button.destructive:hover, button.destructive:hover { background: color-mix(in srgb, var(--destructive) 90%, transparent); }
.button.destructive-outline, button.destructive-outline { background: var(--card); color: var(--destructive-text); border-color: var(--input); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); }
.button.destructive-outline:hover, button.destructive-outline:hover { background: color-mix(in srgb, var(--destructive) 10%, var(--card)); }
.button.link, button.link { background: transparent; color: var(--foreground); padding-inline: 0; text-decoration: underline; text-underline-offset: 4px; }
.button.sm, button.sm { min-height: 2.25rem; padding: 0.25rem 0.75rem; }
@media (max-width: 40rem) { .button.sm, button.sm { min-height: 2.5rem; } }

/* Icons (icons.ts): inline SVG that takes the colour of the text beside it. A brand mark keeps its own colours. */
.icon { width: 1rem; height: 1rem; flex: none; vertical-align: -0.125em; }
.mark { width: 1.25rem; height: 1.25rem; flex: none; }
.mark-dark { display: none; }
@media (prefers-color-scheme: dark) { :root:not([data-mode="light"]) .mark-light { display: none; } :root:not([data-mode="light"]) .mark-dark { display: block; } }
:root[data-mode="dark"] .mark-light { display: none; }
:root[data-mode="dark"] .mark-dark { display: block; }
.note > .icon:first-child { margin-right: 0.375rem; }
/* The Google button, in the colours and spacing of Google's own button: 12px, the G at 20px, 10px, the words, 12px. */
.button.google { gap: 10px; padding: 0 12px; border-radius: 4px; background: #ffffff; color: #1f1f1f; border-color: #747775; }
.button.google:hover { background: color-mix(in srgb, #1f1f1f 8%, #ffffff); }
@media (prefers-color-scheme: dark) {
  :root:not([data-mode="light"]) .button.google { background: #131314; color: #e3e3e3; border-color: #8e918f; }
  :root:not([data-mode="light"]) .button.google:hover { background: color-mix(in srgb, #e3e3e3 8%, #131314); }
}
:root[data-mode="dark"] .button.google { background: #131314; color: #e3e3e3; border-color: #8e918f; }
:root[data-mode="dark"] .button.google:hover { background: color-mix(in srgb, #e3e3e3 8%, #131314); }

/* Forms: a form is only a wrapper for its buttons. */
form { margin: 0; }

/* Alerts: class "ok" is the default alert, "error" the destructive one. */
.ok, .error { position: relative; margin: 1rem 0; padding: 0.75rem 1rem 0.75rem 2.5rem; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--card); color: var(--card-foreground); font-size: 0.875rem; line-height: 1.25rem; overflow-wrap: anywhere; }
.ok > .icon, .error > .icon { position: absolute; left: 1rem; top: 0.875rem; }
.error { border-color: color-mix(in srgb, var(--destructive) 50%, var(--border)); color: var(--destructive-text); }

/* The signed-in header: a simple top bar. */
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; padding: 0.5rem 0 1rem; margin-bottom: 1.5rem; border-bottom: 1px solid var(--border); }
.top .brand { font-size: 1rem; font-weight: 600; letter-spacing: -0.015em; margin-right: 0.5rem; }
.top nav { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }
.top nav a { display: inline-flex; align-items: center; min-height: 2.5rem; padding: 0 0.75rem; border-radius: var(--radius-md); color: var(--muted-foreground); font-size: 0.875rem; font-weight: 500; text-decoration: none; }
.top nav a:hover { background: var(--muted); color: var(--foreground); }
.top nav a[aria-current=page] { background: var(--muted); color: var(--foreground); }
.top .who { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.5rem; margin: 0; }
.top .who strong { color: var(--foreground); }
.top .who span { overflow-wrap: anywhere; }

.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
p.actions { margin: 1.25rem 0 0; }
.list { display: flex; flex-direction: column; gap: 0.75rem; margin: 1rem 0; }

/* A text field, as the app's (components/ui/input.tsx): 2.25rem, the input border, rounded, a ring on focus; the label sits above it. */
label { display: flex; flex-direction: column; gap: 0.375rem; font: 500 0.875rem/1.25rem var(--font); }
input[type=text] { width: 100%; min-width: 0; height: 2.25rem; padding: 0.25rem 0.75rem; border: 1px solid var(--input); border-radius: var(--radius-md); background: transparent; color: var(--foreground); font: 400 1rem/1.5rem var(--font); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); outline: none; transition: color 0.15s, box-shadow 0.15s; }
input[type=text]::placeholder { color: var(--muted-foreground); }
input[type=text]:focus-visible { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 50%, transparent); }
@media (min-width: 48rem) { input[type=text] { font-size: 0.875rem; } }
@media (prefers-color-scheme: dark) { :root:not([data-mode="light"]) input[type=text] { background: color-mix(in srgb, var(--input) 30%, transparent); } }
:root[data-mode="dark"] input[type=text] { background: color-mix(in srgb, var(--input) 30%, transparent); }

label.choice { margin: 1.25rem 0 0.5rem; }
select { width: 100%; min-width: 0; height: 2.25rem; padding: 0.25rem 0.5rem; border: 1px solid var(--input); border-radius: var(--radius-md); background: var(--card); color: var(--foreground); font: 400 1rem/1.5rem var(--font); }
select:focus-visible { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 50%, transparent); }
@media (min-width: 48rem) { select { font-size: 0.875rem; } }

/* The key shown once, and commands to copy. */
pre { margin: 0.75rem 0; padding: 0.875rem 1rem; background: var(--muted); color: var(--foreground); border: 1px solid var(--border); border-radius: var(--radius-lg); font: 0.8125rem/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: all; }
main pre:first-of-type { border-width: 2px; border-color: var(--foreground); font-size: 0.9375rem; }

/* The pages that wait for a refresh (T-0123, T-0125): the app's frame as grey shapes (skeleton.ts, SKELETON_CSS below); the link shows itself after about three seconds. */
main.wait { display: block; max-width: none; margin: 0; padding: 0; background: transparent; border: 0; border-radius: 0; box-shadow: none; }
.later { position: fixed; z-index: 40; left: 0; right: 0; bottom: 1.5rem; margin: 0; text-align: center; opacity: 0; animation: later-show 0s linear 3s forwards; }
@keyframes later-show { to { opacity: 1; } }
${SKELETON_CSS}`;
