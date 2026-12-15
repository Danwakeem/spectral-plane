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
main.wide, main.medium { background: transparent; border: 0; box-shadow: none; padding: 0; margin: 1rem auto 3rem; }
main.wide { max-width: 72rem; }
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

/* Forms. */
form { margin: 0; }
label { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.875rem; font-weight: 500; line-height: 1; }
input[type=text] { width: 100%; min-height: 2.5rem; padding: 0.25rem 0.75rem; border: 1px solid var(--field); border-radius: var(--radius-md); background: transparent; color: var(--foreground); font: 400 0.875rem/1.25rem var(--font); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); }
input[type=text]::placeholder { color: var(--muted-foreground); }
input[type=text]:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.make { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.75rem; }
.make label { flex: 1 1 14rem; }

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

/* Cards: header, content, footer. A page and a key are cards. */
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 21rem), 1fr)); gap: 1rem; margin: 1rem 0; }
.page, .key, .card { display: flex; flex-direction: column; gap: 1rem; min-width: 0; padding: 1.25rem; background: var(--card); color: var(--card-foreground); border: 1px solid var(--border); border-radius: var(--radius-xl); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); }
.card-header { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; min-width: 0; }
.card-header h2, .page h2 { margin: 0; font-size: 1rem; line-height: 1.375rem; font-weight: 600; letter-spacing: -0.01em; color: var(--card-foreground); overflow-wrap: anywhere; word-break: break-word; }
.card-content { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; font-size: 0.875rem; line-height: 1.25rem; }
.card-content p { margin: 0; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; }
.facts dt { color: var(--muted-foreground); }
.facts dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.card-footer, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.page .card-footer { margin-top: auto; justify-content: space-between; padding-top: 0.25rem; }
.page .card-footer:empty { display: none; }
p.actions { margin: 1.25rem 0 0; }
.list { display: flex; flex-direction: column; gap: 0.75rem; margin: 1rem 0; }
.key { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem 1rem; padding: 1rem 1.25rem; }
.key .grow { flex: 1 1 14rem; min-width: 0; }
.key p { margin: 0; overflow-wrap: anywhere; }
.key .name { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; font-size: 0.9375rem; }
.key .name strong { min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
.key .note { margin-top: 0.25rem; }
.more { margin: 1.5rem 0 0; }

/* Badges: default, secondary, outline, destructive. */
.badge { display: inline-flex; align-items: center; padding: 0.125rem 0.625rem; border: 1px solid transparent; border-radius: 9999px; background: var(--primary); color: var(--primary-foreground); font-size: 0.75rem; font-weight: 600; line-height: 1rem; white-space: normal; }
.badge.secondary { background: var(--secondary); color: var(--secondary-foreground); }
.badge.outline { background: transparent; color: var(--foreground); border-color: var(--input); }
.badge.destructive { background: var(--destructive); color: var(--destructive-foreground); }

/* Your profile (R-0017): the picture, or an initials mark in one of six colours chosen in code. */
.profile-picture { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; margin: 0.75rem 0; }
.avatar { display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; flex: none; border-radius: 9999px; object-fit: cover; background: color-mix(in srgb, var(--hue, var(--muted-foreground)) 28%, var(--card)); color: var(--foreground); font-size: 1rem; line-height: 1; font-weight: 600; }
img.avatar { background: var(--muted); }
.avatar.c0 { --hue: #2563eb; } .avatar.c1 { --hue: #16a34a; } .avatar.c2 { --hue: #d97706; } .avatar.c3 { --hue: #db2777; } .avatar.c4 { --hue: #7c3aed; } .avatar.c5 { --hue: #0d9488; }

/* The key shown once, and commands to copy. */
pre { margin: 0.75rem 0; padding: 0.875rem 1rem; background: var(--muted); color: var(--foreground); border: 1px solid var(--border); border-radius: var(--radius-lg); font: 0.8125rem/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: all; }
main pre:first-of-type { border-width: 2px; border-color: var(--foreground); font-size: 0.9375rem; }
.panel { padding: 1.25rem 1.5rem; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-xl); box-shadow: 0 1px 2px rgb(0 0 0 / 0.05); margin: 1rem 0; }
.panel > :first-child { margin-top: 0; }
.panel > :last-child { margin-bottom: 0; }
.panel h2 { margin-top: 0; }
.panel.empty > .icon { display: block; width: 1.5rem; height: 1.5rem; margin-bottom: 0.5rem; color: var(--muted-foreground); }
`;
