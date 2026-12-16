---
task: T-0134
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 590921fdf75e88979193397aa28042425c2beada
verdict: pass-with-notes
---

# T-0134 verification

One round. Risk `standard`. I reviewed commit 590921f, one commit on `main` f61a26b (branch `t-0134-main`). It adds three files: `docs/research/R-0021-siri-ai.md`, the contract and `result.md`. No product code.

## Acceptance criteria

1. **Questions 1 to 4 answered, claims marked, no blog presented as Apple: pass.**
   - §1 to §4 answer the four questions.
   - Every Apple statement carries [read], [inferred] or [unknown]. Source table §7 gives the address, the date read (2026-12-16) and the page's own date, or "no date shown".
   - The two outside claims are named as claims only: chatforest.com on MCP in iOS 27, and Gurman, MacRumors and others on Claude or Gemini as Siri extensions (§1 l.47, §4 l.127, §7 l.220).
2. **Recommendation, decisions and smallest first step: pass.** §5.1 gives the recommendation. §5.2 has five decisions (D1 to D5), each with options and a recommended one. §5.3 is a first step on the founder's phone.
3. **Lint passes and `result.md` says what could and could not be read: pass.** `scripts/work-check lint` printed `128 task(s) ok` (exit 0) on this head. `result.md` has a "What could and could not be read" section.

## Spot checks (fetched 2026-12-16, treated as data)

| Claim in R-0021 | Page fetched | Result |
| --- | --- | --- |
| Custom actions only through the Developer Preview: "Build your app with Xcode, sign it with a development profile…" or "Distribute your app to internal testers in TestFlight"; external TestFlight and the App Store get only schema domains (§3.1 l.64) | developer.apple.com …/appintents/siri-ai-developer-preview (JSON data) | Matches word for word. |
| The only Siri AI extension named is ChatGPT: "tap Set Up Extensions, tap ChatGPT, then turn on Use Extension" (§1 l.41) | support.apple.com …/iph00fd3c8c2/27/ios/27 | Matches. No other extension is named, and the page has no "MCP". The first fetches answered 429; a retry after about 90 s worked. |
| MCP is named for Xcode only (§1 l.43, l.44) | wwdc2026/102 (State of the Union), wwdc2026/101 (keynote), 5 App Intents doc pages | The State of the Union quote matches, and its plugin passage says "tools using the Model Context Protocol". The keynote and the five App Intents pages contain no "MCP" or "Model Context Protocol". |
| "Get Contents of URL": "Request Body allows you to send JSON, a Form, or a File" for POST, PUT or PATCH; Headers not confirmed (§4 l.126) | support.apple.com …/shortcuts/request-your-first-api-apd58d46713f/ios | Matches. The page mentions "Show More" but no Headers field in the text, so marking Headers [unknown] is correct. |
| "Use Model": Cloud uses Private Cloud Compute, Cloud Pro has "extended context", and server-side models have "daily usage limits" (§4 l.126) | support.apple.com …/shortcuts/use-apple-intelligence-in-shortcuts-tpg3vrvwmclv/ios | All three quotes match. The first fetch answered 429. |

Not fetched: S1 (the Siri settings page), because of repeated 429s. I relied on S2 for the settings path.

## Our side of the first step

- `workers/api/README.md` l.22 and l.28 document `POST /v1/artifacts` with `Authorization: Bearer <publish key>` and body `{"title","html"}`, which returns `viewUrl`. l.344 says `/v1` is served on both hosts, so `https://app.speck.page/v1/artifacts` is right.
- README l.336 and l.342 confirm "no registration endpoint" (§2 l.57).
- The `Origin` and `Sec-Fetch-Site` refusal in §3.4 matches README l.22.
- The report and the task files contain no key, no secret and no page view link. Every URL is an Apple, Anthropic-connector or our documented host address. The handoff artifact id does not appear.

## Blocking findings

None.

## Suggestions (non-blocking)

- **§5.3 step 4.3:** add one line for the case where the request fails. README l.22 says Cloudflare's Browser Integrity Check rejects some default `User-Agent`s with error 1010 before the Worker runs. Whether Shortcuts' default User-Agent passes is untested, so it belongs in what the phone test settles. The founder could then tell a 1010 apart from a key problem (401).
- R-0021 is a research report, so it does not repeat the README; the how-to proposed in D5 is where the User-Agent note belongs if the Shortcut works.
