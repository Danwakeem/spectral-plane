// T-0157: a page shown inside the app reads and writes its saved data for its owner. In Chromium against both Workers under local 'npm run dev' (the sign-in
// stand-in is as in visitors-react.test.mjs). The owner opens a copy of the Board template at /pages/<id>: its cards come from state, not the "Open the public
// link" note. Then a restricted page of their own: its script reads a value, and a write from the page is stored; the viewer's address and /s/ still answer
// it as unknown. Waits are on locators and polled values only (FDN-027).
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FOUNDER_KEY, startStack } from "./stack.mjs";

let stack, browser, context, page, github;
const who = { id: 75701, login: "frame-state-person" };
const tokens = new Map();
let codes = 0;

async function standIn() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://stand-in");
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && url.pathname === "/login/oauth/authorize") {
      const code = `react-code-${++codes}`;
      tokens.set(`gho_${code}`, who);
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return response.writeHead(302, { Location: back.toString() }).end();
    }
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = new URLSearchParams(body);
      const right = form.get("client_secret") === "browser-test-client-secret" && tokens.has(`gho_${form.get("code")}`);
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify(right ? { access_token: `gho_${form.get("code")}`, token_type: "bearer", scope: "" } : { error: "bad_verification_code" }));
    }
    if (request.method === "GET" && url.pathname === "/user") {
      const person = tokens.get(/^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1]);
      response.setHeader("Content-Type", "application/json");
      return person ? response.end(JSON.stringify(person)) : response.writeHead(401).end("{}");
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}


beforeAll(async () => {
  github = await standIn();
  stack = await startStack({ github: `http://127.0.0.1:${github.address().port}` });
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light" });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
}, 180_000);

afterAll(async () => {
  await browser?.close();
  github?.close();
  await stack?.stop();
});

const bearer = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const META = '<title>t</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d">';
// The page reads its data with fetch to /s/<its own id> (the last part of its address, as the Board does) and writes with a POST to the same address.
const STATE_PAGE = `<!doctype html>${META}<body><p id="v">loading</p><button id="w" type="button">Save from the page</button>
<script>
var id=location.pathname.split('/').pop(),seq=0;
function load(){return fetch('/s/'+id).then(function(r){return r.json()}).then(function(j){var s=j.slots.note;seq=s?s.seq:0;document.getElementById('v').textContent=s?s.value:'none'})}
document.getElementById('w').onclick=function(){fetch('https://speck.page/s/'+id,{method:'POST',body:JSON.stringify({key:'note',value:'from the page',baseSeq:seq})}).then(function(r){return r.json()}).then(load)};
load();
</script></body>`;
const see = (locator) => locator.first().waitFor({ state: "visible" });
const frameOf = () => page.frameLocator('iframe[title="Your page"]');

describe("a page in the app has its saved data", () => {
  it("shows the Board's cards from state in the app's page view, and a restricted page reads and writes its data there while the viewer still answers it as unknown", async () => {
    await page.goto(`${stack.app}/`);
    await page.getByRole("link", { name: "Continue with GitHub" }).click();
    await page.waitForURL(`${stack.app}/pages`);
    const accountId = (await stack.query("SELECT id FROM accounts WHERE github_id = ?", who.id))[0].id;
    const key = (await (await fetch(`${stack.api}/v1/accounts/${accountId}/keys`, { method: "POST", headers: bearer(FOUNDER_KEY), body: "{}" })).json()).key;

    // A copy of the Board (public), opened in the app: cards from state, no "Open the public link" note.
    const copied = await page.evaluate(async () => {
      const { csrf } = await (await fetch("/_api/session")).json();
      const made = await fetch("/_api/templates/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, templateId: "board", visibility: "public" }) });
      return made.json();
    });
    await page.goto(`${stack.app}/pages/${copied.artifactId}`);
    await see(frameOf().locator("article h3 button"));
    expect(await frameOf().locator("article").count()).toBeGreaterThan(0);
    expect(await frameOf().locator("body").textContent()).not.toContain("Open the public link");

    // A restricted page of their own, with one value saved by their agent.
    const made = await fetch(`${stack.api}/v1/artifacts`, { method: "POST", headers: bearer(key), body: JSON.stringify({ title: "Notes", html: STATE_PAGE, visibility: "restricted" }) });
    expect(made.status).toBe(201);
    const { artifactId } = await made.json();
    expect((await fetch(`${stack.api}/v1/artifacts/${artifactId}/state`, { method: "POST", headers: bearer(key), body: JSON.stringify({ key: "note", value: "from the agent", baseSeq: 0 }) })).status).toBe(200);
    await page.goto(`${stack.app}/pages/${artifactId}`);
    await expect.poll(() => frameOf().locator("#v").textContent()).toBe("from the agent");
    await frameOf().locator("#w").click();
    await expect.poll(() => frameOf().locator("#v").textContent()).toBe("from the page");
    const stored = (await stack.query("SELECT value, updated_by FROM state_slots WHERE artifact_id = ? AND key = 'note'", artifactId))[0];
    expect(stored.value).toBe('"from the page"');
    expect(stored.updated_by).toBe(`user:${accountId}`);

    // A looping page is refused at once past 120 asks in the view (T-0206): 120 answered, then a 429 rate_limited. It is told from the frame's own fetches.
    await page.goto(`${stack.app}/pages/${artifactId}`);
    await expect.poll(() => frameOf().locator("#v").textContent()).toBe("from the page");
    const looped = await frameOf().locator("body").evaluate(async () => {
      const id = location.pathname.split("/").pop();
      return Promise.all(Array.from({ length: 121 }, () => fetch("/s/" + id).then(async (r) => ({ status: r.status, body: await r.text() }))));
    });
    // The page's own load used one ask of the 120, so of 121 more, 119 are answered and 2 refused.
    const refused = looped.filter((a) => a.status === 429);
    expect(looped.filter((a) => a.status === 200).length).toBe(119);
    expect(refused.length).toBe(2);
    expect(JSON.parse(refused[0].body).error.code).toBe("rate_limited");

    // The public side did not change: the restricted page has no viewer address and its /s/ is unknown.
    const links = await stack.query("SELECT link_id FROM links WHERE artifact_id = ?", artifactId);
    for (const row of links) {
      expect((await fetch(`${stack.view}/s/${row.link_id}`)).status).toBe(404);
      expect((await fetch(`${stack.view}/a/${row.link_id}`)).status).toBe(404);
    }
  });
});
