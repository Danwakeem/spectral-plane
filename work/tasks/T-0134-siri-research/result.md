---
task: T-0134
author: researcher
---

## Summary

Report: `docs/research/R-0021-siri-ai.md`. No product code.

- **Q1:** Siri AI does not use a remote MCP server a person adds. No Apple page says so. Apple's Siri settings page has no such setting, the only Siri extension Apple names is ChatGPT, and Apple names MCP only for Xcode 27. The one blog that says otherwise cites no Apple source.
- **Q2:** So nothing changes on our MCP server for Siri, and Siri does not show our MCP Apps view. Siri shows an app's SwiftUI snippet instead.
- **Q3:** An App Intents app is the Siri AI route. On iOS 27.3, Siri AI calls an app's custom actions only in the Siri AI Developer Preview: a build run from Xcode or sent to internal TestFlight testers. App Store apps get only Apple's schema actions, and "publish a web page" fits none of them. It needs Swift (AP-012 proposal) and a Mac. Whether Siri can pass a whole HTML page as a parameter is unknown; Apple's guidance points to short values.
- **Q4:** A Shortcut works today: Apple's "Use Model" (Cloud) writes the HTML, "Get Contents of URL" posts it to `/v1/artifacts` with a key, "Hey Siri, <name>" runs it. Claude or Gemini inside Siri is a news report only; Apple names ChatGPT alone.
- **Recommendation:** build the Shortcut first (no code, no Mac, no charge). Propose a Swift App Intents app only if it falls short. Five decisions and a phone test are in §5.

## Acceptance criteria

1. Questions 1 to 4 answered, each Apple claim marked [read], [inferred] or [unknown]; sources with address, date read and page date in §7; blog claims named as claims only → R-0021 §1 to §4, §7.
2. Recommendation, five decisions and the smallest first step → R-0021 §5.
3. `scripts/work-check lint` passes (run before commit); what could and could not be read is below.

## What could and could not be read

- **Read (2026-12-16):** WWDC26 session pages with transcripts (keynote, State of the Union, five Siri and App Intents sessions, the Xcode special presentation); iOS & iPadOS 27, 27.2, 27.3 and 27.4 beta release notes; App Intents documentation (Siri AI Developer Preview, custom actions, ToolIntent, GenerableEntity, app schema domains, Notes `createNote`, app skills); Apple Support iOS 27 pages (Siri settings, ChatGPT, Siri AI, What's new, Shortcuts API and Apple Intelligence, run shortcuts with Siri); two Apple newsroom releases; App Store Connect help on internal testers; the Xcode Cloud page.
- **Partly:** Apple developer forum threads redirect a plain request to a "verify human" page; I read them through a page-reading tool (summary with quotes). Neither has an Apple engineer's answer.
- **Not found on any Apple page:** a length limit for intent `String` parameters; whether "Get Contents of URL" has a Headers field; whether internal TestFlight needs review; model context sizes; whether a Siri extension can use an assistant's connectors.
- **Not possible here:** nothing was tried on an iPhone or a Mac. Apple Support answered HTTP 429 once; a slower retry worked. No host was blocked by the network policy.

## How to verify

- Open the addresses in R-0021 §7 and search each for "MCP" and "Model Context Protocol".
- On an iPhone with iOS 27.3: follow R-0021 §5.3.
- `scripts/work-check lint`

## Limitations and follow-ups

- Apple's Siri AI is a beta and the Developer Preview API "may change"; recheck at iOS 27.4 and WWDC 2027.
- The founder's region (Siri AI is not in the EU on iOS) is unknown to me and decides whether Siri AI routes work for him.

## Proposals

- D1 to D5 in R-0021 §5.2. If an app is wanted, a Swift proposal under AP-012 is needed first.

## Founder proof (2026-12-16)
- The founder built the Shortcut and published a page with it: "The shortcut worked and it published a page." and "I think we can call the proof of concept for the Shortcuts app complete." A mobile app stays in the backlog.
