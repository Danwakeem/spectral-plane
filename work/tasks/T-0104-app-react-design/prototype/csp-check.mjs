// Throwaway prototype for R-0018 (T-0104). Run: npm install --ignore-scripts && npx vite build, then
// node csp-check.mjs "$PWD/dist" <path to playwright/index.mjs>. Remove the nonce from the policy below to see the two violations.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
const dist = process.argv[2];
const pw = await import(process.argv[3]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'nonce-N0NCE'; img-src 'self'; connect-src 'self'; font-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'";
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let file = url.pathname.startsWith("/_app/") ? join(dist, url.pathname.slice(5)) : join(dist, "index.html");
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Content-Security-Policy": CSP }); res.end(body); }
  catch { res.writeHead(404, { "Content-Security-Policy": CSP }); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
const violations = [];
page.on("console", (m) => { if (/Content Security Policy|Refused/i.test(m.text())) violations.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => violations.push("pageerror: " + e.message));
await page.goto(`http://127.0.0.1:${port}/pages`);
await page.getByRole("link", { name: /Q3 plan/ }).waitFor();
console.log("title rendered as text:", await page.getByRole("link", { name: /Q3 plan/ }).textContent());
await page.getByRole("button", { name: "Open menu" }).click();
await page.getByRole("dialog").waitFor();
console.log("sheet open; body style:", await page.evaluate(() => document.body.getAttribute("style")), "style elements:", await page.evaluate(() => document.querySelectorAll("style").length));
await page.keyboard.press("Escape");
await page.getByRole("button", { name: /Actions for/ }).click();
await page.getByRole("menuitem", { name: /Archive/ }).waitFor();
console.log("menu open; style elements:", await page.evaluate(() => document.querySelectorAll("style").length));
console.log("violations:", JSON.stringify(violations, null, 1));
await browser.close(); server.close();
