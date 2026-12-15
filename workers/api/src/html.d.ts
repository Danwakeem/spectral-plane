// Wrangler's default rules load an .html file as text (the page preview's interface).
declare module "*.html" {
  const html: string;
  export default html;
}
