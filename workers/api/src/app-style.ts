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
  :root {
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
@media (prefers-color-scheme: dark) { .mark-light { display: none; } .mark-dark { display: block; } }
.note > .icon:first-child { margin-right: 0.375rem; }
/* The Google button, in the colours and spacing of Google's own button: 12px, the G at 20px, 10px, the words, 12px. */
.button.google { gap: 10px; padding: 0 12px; border-radius: 4px; background: #ffffff; color: #1f1f1f; border-color: #747775; }
.button.google:hover { background: color-mix(in srgb, #1f1f1f 8%, #ffffff); }
@media (prefers-color-scheme: dark) {
  .button.google { background: #131314; color: #e3e3e3; border-color: #8e918f; }
  .button.google:hover { background: color-mix(in srgb, #e3e3e3 8%, #131314); }
}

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

/* The key shown once, and commands to copy. */
pre { margin: 0.75rem 0; padding: 0.875rem 1rem; background: var(--muted); color: var(--foreground); border: 1px solid var(--border); border-radius: var(--radius-lg); font: 0.8125rem/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: all; }
main pre:first-of-type { border-width: 2px; border-color: var(--foreground); font-size: 0.9375rem; }

/* The pages that wait for a refresh (T-0123): only the planet, spinning and wobbling; the link shows itself after about three seconds. */
main.wait { background: transparent; border: 0; box-shadow: none; padding: 0; max-width: none; min-height: 70vh; margin: 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5rem; }
.planet { width: 7rem; animation: planet-wobble 1.6s steps(8, jump-none) infinite alternate; }
.planet svg { display: block; width: 100%; height: auto; image-rendering: pixelated; animation: planet-spin 2.4s steps(12, end) infinite; }
.later { opacity: 0; animation: later-show 0s linear 3s forwards; }
@keyframes planet-spin { from { transform: rotateY(0deg); } to { transform: rotateY(360deg); } }
@keyframes planet-wobble { from { transform: rotate(-8deg) translateY(-0.25rem); } to { transform: rotate(8deg) translateY(0.25rem); } }
@keyframes later-show { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .planet, .planet svg { animation: none; } }
`;
