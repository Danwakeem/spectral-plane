// Wrangler's `rules` in wrangler.jsonc load a .css file as text (the look's stylesheets, for the page preview).
declare module "*.css" {
  const css: string;
  export default css;
}
