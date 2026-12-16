---
id: R-0021
task: T-0134
title: Siri AI and Spectral Plane pages: MCP, App Intents, or Shortcuts
author: researcher
date: 2026-12-16
revision: 1
status: research (recommendation and five decisions for the founder)
aps: [AP-012, AP-017, AP-025]
---

# R-0021 Siri AI and Spectral Plane pages

The founder asked, 2026-12-16: "If we wanted to be able to create pages like this with Siri AI but I need to build an iOS app or does Siri AI happen to support MCP apps like this?"

## The answer in short

- **Siri AI does not use a remote MCP server that a person adds.** No Apple page found says it does. Apple's own pages name MCP only for Xcode 27's coding tools. Siri reaches third-party apps through App Intents. (§1)
- **So there is nothing to change on our MCP server for Siri.** It would not show our MCP Apps view either. (§2)
- **An iOS app with App Intents is the Siri AI route.** But on today's iOS 27.3, Siri AI calls an app's *custom* actions (such as "publish a page") only in the **Siri AI Developer Preview**. That works only for an app built in Xcode and run on the device, or sent to internal TestFlight testers. An App Store app gets only Apple's fixed "schema" actions, and none of them is "publish a web page". The app needs Swift (a new language, AP-012) and a Mac to build. (§3)
- **A Shortcut needs no app, no Mac and no Swift.** A Shortcut can ask Apple's cloud model to write the HTML and then send it to our `POST /v1/artifacts` with a key. "Hey Siri, <shortcut name>" runs it. This is the smallest test that proves Siri can publish a page on the founder's own phone. (§4)
- **Recommendation:** build the Shortcut first (no code, no cost). Write a Swift proposal for an App Intents app only if the Shortcut is not enough. (§5)

## How to read this report

Every statement about Apple is marked:

- **[read]**: I read it on an Apple page today. The source table (§7) gives the address, the date I read it (2026-12-16) and the page's own date.
- **[inferred]**: my conclusion from what I read. It is not on an Apple page.
- **[unknown]**: I could not find it. §5.3 says how to settle it on an iPhone.

Blogs and news sites are cited only as "claims that Apple's pages do not support". None stands in for Apple.

## 1. Question 1: does Siri AI use a remote MCP server a person adds?

**No, as far as every Apple page I could read shows.**

What I read:

- **Apple's Siri settings page for iOS 27 has no MCP section.** "Change Siri settings on iPhone" (iOS 27) has these sections: activate Siri, language, voice, how Siri responds, tell Siri about yourself, Visual Intelligence, Excluded Apps, Suggestions. No "MCP", "connector" or "server". [read, S1]
- **The only third-party AI in Siri on Apple's pages is ChatGPT.** "Turn on ChatGPT on iPhone" (iOS 27) says: "If you're using Siri AI (Beta), tap Set Up Extensions, tap ChatGPT, then turn on Use Extension." No other extension is named. No MCP. [read, S2]
- **Apple says Siri reaches apps through App Intents.** "Apple Intelligence combines language models with your app's actions and content to power Siri AI. It uses the app intents, app entities, and app enumerations you define." [read, S3] "Siri can only find custom content and perform custom actions an app makes explicitly available using App Intents." [read, S4]
- **Apple names MCP only for Xcode.** Platforms State of the Union: Xcode's agent tools are "powered by the Model Context Protocol. With MCP, Xcode also connects to the tools you already use, from design apps like Figma to services like GitHub." [read, S5] The Xcode special presentation: an Xcode plugin "can contain MCP tools". [read, S6] Apple's developer press release: "With plug-ins, developers can extend Xcode with custom skills, bring in the tools they use every day through the Model Context Protocol". [read, S7]
- **No "MCP" in these Apple pages** (I searched each page's full text): the WWDC26 keynote transcript; the Siri sessions "Build intelligent Siri experiences with App Schemas", "Explore advanced App Intents features for Siri and Apple Intelligence", "Code-along: Make your app available to Siri", "Discover new capabilities in the App Intents framework", "Announcing Apple's next big step for Siri and iPhone"; the iOS & iPadOS 27, 27.2, 27.3 and 27.4 beta release notes; the App Intents articles on Siri AI; the newsroom release "Apple introduces Siri AI"; the Apple Intelligence developer page; the WWDC26 iOS guide; the Apple Support pages on Siri AI, Siri settings, ChatGPT and "What's new in iOS 27". [read, S8 to S20]
- **Apple's developer forums have no Apple answer on MCP in Siri.** Thread 809361 ("Is MCP (Model Context Protocol) supported on iOS/macOS?", Dec 2025) has no Apple engineer reply. Thread 842379 (Aug 2026 onwards) is one developer's own MCP library for Foundation Models apps; no Apple badge, and it never mentions Siri. It says "FoundationModels has zero MCP support of its own". That is the developer's claim, not Apple's. [read, S21, S22]

Conclusion: Siri AI has no "add a remote MCP server" setting, and Apple documents none. [inferred from all of the above] The blog that says iOS 27 lets a person register an MCP server for Siri (chatforest.com) cites no Apple page. Nothing on Apple's pages supports it.

What I could not exclude: an unannounced setting in a later beta. [unknown] §5.3 says what to look at on the phone.

## 2. Question 2: if yes, what our server would need

The answer to question 1 is no, so this is short.

- Nothing on our MCP server (`POST /mcp`, Streamable HTTP, a key or OAuth) is used by Siri. [inferred from §1]
- Siri does not show our MCP Apps view (`ui://speck/page-preview-1`). Apple's way to show an app's result in Siri is a SwiftUI "snippet" that the app returns from an intent ("I add the ShowsSnippetView return type to my perform method. This lets me return an IntentResult with a SwiftUI view") [read, S10], or a card snippet [read, S4]. That is native iOS code, not HTML.
- If Apple adds MCP later, our server has one gap to check first: it has no dynamic client registration endpoint, only client metadata documents (`workers/api/README.md`, "OAuth for connectors"). Some clients need registration. [inferred]

## 3. Question 3: the App Intents route (an iOS app)

### 3.1 What Siri AI can call today

- **Custom actions need the Developer Preview.** "With the Siri AI Developer Preview, Siri can understand context, find content, and perform actions not only for functionality and data that fits system-defined app schema domains, but also for custom actions and information." [read, S4]
- **Who gets the Developer Preview:** iOS 27.3 or later, on a device with Apple Intelligence, in a region with Siri AI, and only when you "Build your app with Xcode, sign it with a development profile, and run it on the device" or "Distribute your app to internal testers in TestFlight". "If you distribute your app to external testers in TestFlight or publish it on the App Store, the Developer Preview functionality is unavailable for your app. In those cases, Siri AI understands only actions and content that fit system-defined app schema domains." [read, S4, S13]
- **For the founder alone, that is enough.** Internal TestFlight takes "up to 100 internal testers (App Store Connect users with access to your content)", and "Internal testers can download and test all builds for 90 days." [read, S23] So the founder can use custom Siri actions on his own phone without the App Store. [inferred]
- **The App Store route would be narrow.** The schema domains that work with Siri are Audio, Calendar, Camera, Clock, Mail, Maps, Messages, Notes, Phone, Photos, Reminders, in-app search and Video. Browser, Files, Word processor, Reader, Presentation, Spreadsheet, Whiteboard and Journaling work "with the Shortcuts app but don't make your conforming types discoverable by Apple Intelligence and Siri". [read, S24] The closest Siri domain is Notes: `createNote` takes `name` and `content` (both `AttributedString`). [read, S25] Calling "publish a page" a "note" would be a stretch. [inferred]
- **"Siri AI" may change.** "During the Siri AI Developer Preview, the App Intents API and Siri functionality may change." [read, S4]
- **Siri AI is not in the EU on iOS.** "Siri AI will not initially be available in the EU on iOS." [read, S2, S18] Where the founder is: [unknown]. This decides whether any Siri AI route works for him.

### 3.2 A minimal app

Three tool intents, each marked `@AppIntent(.tool)` [read, S26]:

| Intent | Parameters | Calls |
| --- | --- | --- |
| Publish a page | title (String), what the page is about (String) | `POST /v1/artifacts` `{title, html}` |
| Revise a page | the page (an entity), what to change (String) | `GET .../versions/{n}`, then `POST .../versions` `{baseVersion, html}` |
| List my pages | none, or a search word | `GET /v1/artifacts?query=` |

- Pages would be an `AppEntity` with a query over `GET /v1/artifacts`, so Siri can find "my budget page". [inferred, from S4 and S26]
- Each intent needs a clear title and description, and each parameter a title and description; "Write each description for someone who doesn't know your app". [read, S26]
- Siri shows the result as the app's snippet: title, a "page published" line, and a link that opens the page. [inferred from S4, S10]
- An "app skill" (a `SKILL.md` in the app) can tell Siri how to chain the intents, for example "read the page before you revise it". "You can't use app skills to enforce deterministic behavior." [read, S27]
- Adding any tool intent makes the app's App Shortcuts unavailable to Siri (they stay in Spotlight and Shortcuts). [read, S4]

### 3.3 Can Siri pass a whole HTML page as a parameter?

**[unknown].** Apple's pages give no length limit for a `String` parameter. They say the best tools are "actions that a person can request in a single sentence, with parameters that Siri can fill in from that request" [read, S26]. A generable entity is filled "directly from the context of a person's request" [read, S28]. That describes short values taken from what the person said, not a long document the model writes. [inferred]

So the app should not rely on Siri writing the HTML. [inferred] Two ways:

- **The app writes the HTML.** It takes Siri's short brief and calls a model itself: Apple's Foundation Models framework, or a paid model API. The on-device model's size is not something I checked. [unknown] A paid API would charge and needs the founder's go-ahead (AP-025).
- **Siri passes the HTML.** Worth one test in the Developer Preview, not a design to build on. [inferred]

### 3.4 Sign-in

- **A personal key**, made in the app at `app.speck.page` and pasted once into the iOS app, kept in the Keychain. It uses the existing `/v1` routes as they are. [inferred]
- **OAuth** (our `/authorize`, with a client metadata document) would need a redirect address the app owns, and a check that our OAuth library accepts it. [inferred] Not needed for one user.
- Our `/v1` routes refuse a request with an `Origin` or `Sec-Fetch-Site` header. A native app does not send them. [inferred; check in the first test]

### 3.5 Cost

- Apple Developer Program: already paid (FDN-051).
- Xcode Cloud: "Apple Developer Program membership includes 25 compute hours per month." More is paid, from US$49.99 a month for 100 hours. Not to be bought. [read, S29]
- Internal TestFlight: no charge named on the page I read. [unknown, but I know of none]
- App Review: needed for the App Store and external TestFlight, not for internal testers as far as I know. The internal-testers page does not say. [unknown] For the Developer Preview the App Store gives nothing anyway (§3.1).
- A model API to write the HTML, if chosen: would charge. Named, not bought.

### 3.6 Language

The app would be Swift. That is a new language for the repository. Per AP-012 it needs a proposal and the founder's approval. This report does not decide it.

### 3.7 Building from our cloud sessions, which have no Mac

Plainly:

- **We can write the Swift code and the intents in a cloud session.** We cannot compile it, run it, sign it or run the Siri tools there. [inferred]
- **Xcode needs a Mac.** The Siri Integration Advisor is in Xcode [read, S4]. Xcode Cloud is set up from Xcode: "configure a workflow in Xcode" [read, S29]. So the first setup needs a Mac, even if later builds run in Xcode Cloud. [inferred]
- **GitHub's macOS runners** could build and upload to TestFlight with signing secrets. Whether they are free for this repository, and whether the work is worth it, I did not check. [unknown]
- **Testing Siri itself needs the phone.** The founder speaks the request. Apple's "Siri Evaluations" framework scripts Siri requests [read, S4], but it runs from Xcode. [inferred]

Without a Mac, the App Intents route cannot be built or tested. [inferred]

## 4. Question 4: other routes

- **Shortcuts with "Get Contents of URL".** Works today, with no app. "Request Body allows you to send JSON, a Form, or a File" with POST, PUT or PATCH. [read, S30] The "Use Model" action can write the HTML first, with "Cloud" ("Uses Apple's Private Cloud Compute to handle complex requests") or "Cloud Pro" ("extended context"). [read, S31] Server-side Apple models have "daily usage limits". [read, S31] Siri runs a shortcut when you "say the name of a shortcut". [read, S32] Not read: whether Get Contents of URL has a Headers field for `Authorization: Bearer`. [unknown; check under Show More on the phone] The key would sit inside the shortcut, so the shortcut must not be shared. [inferred]
- **A third-party assistant inside Siri ("Extensions").** Apple's pages show "Set Up Extensions" in Siri AI settings, with only ChatGPT named. [read, S2] Requests go to ChatGPT, and "you choose what content to send". [read, S2, S20] Nothing on Apple's pages says the extension can use the person's ChatGPT connectors or MCP servers. [unknown; I infer it does not] Claude or Gemini as Siri extensions is a report by Bloomberg's Mark Gurman, repeated by MacRumors, 9to5Mac and others. Apple's pages do not confirm it.
- **The Claude app on the phone, with our connector.** It already works: `workers/api/README.md` gives the steps (Customize, Connectors, `https://app.speck.page/mcp`). It is not Siri, but it is voice and phone today, with our MCP Apps view. Whether the Claude app offers its own App Intents to Siri I did not check. [unknown]

## 5. Recommendation and decisions

### 5.1 Recommendation

Prove the route with a Shortcut now. It needs no code, no app, no Mac and no charge, and it uses our existing `/v1` API as it is. If the founder then wants Siri AI to pick "publish", "revise" or "list" from free speech, and to show a card, write a Swift proposal (AP-012) for a small App Intents app installed by internal TestFlight. Do not plan on MCP in Siri.

### 5.2 Decisions for the founder

**D1. Which route first?**
- a) A Shortcut ("Hey Siri, speck page"): no app. **Recommended.**
- b) An iOS app with App Intents now: needs a Mac and a Swift proposal.
- c) Wait for Apple to add MCP to Siri: nothing on Apple's pages suggests it.

**D2. Who writes the HTML in the Shortcut?**
- a) Apple's "Use Model" with Cloud or Cloud Pro: no charge, daily limits. **Recommended.**
- b) The ChatGPT extension model in Use Model: needs the ChatGPT extension on.
- c) A model on our server: a paid API; needs your go-ahead (AP-025). Not recommended.

**D3. How does the Shortcut sign in?**
- a) A new personal key named "Siri shortcut", made on `app.speck.page`, revoked if the phone is lost. **Recommended.**
- b) Reuse an existing key: one leak then means revoking keys other agents use.

**D4. If an app is wanted later, how is it built?**
- a) Write the Swift proposal (AP-012) only after the Shortcut has been used for a while and falls short; build on a Mac you have access to; install by internal TestFlight. **Recommended.**
- b) Propose it now and use Xcode Cloud (25 hours a month included).
- c) Try GitHub's macOS runners: first check the cost and the signing set-up.

**D5. Do we keep the Shortcut in the repository?**
- a) Once it works on your phone, a short how-to in `workers/api/README.md`, with no key in it. **Recommended.**
- b) Keep it on your phone only.

### 5.3 The smallest first step, on your own phone

1. **Check Siri AI.** Settings, Siri. You should see "Siri AI (Beta)" and a "Set Up Extensions" line (S2). If Siri AI is not there (for example in the EU), the Siri AI routes do not work for you yet; a plain Siri shortcut still does.
2. **Look for MCP.** In Settings, Siri, and under "Set Up Extensions", look for the words "MCP", "Model Context Protocol", "Connectors", "Add server". On today's Apple pages none exists. If you see one, tell us: it would reopen question 2.
3. **Make a key.** On `app.speck.page`, make a personal key named "Siri shortcut".
4. **Build the shortcut** in the Shortcuts app, named "Speck page":
   1. "Dictate Text" (or "Ask for Input"): what the page is about.
   2. "Use Model", Cloud: "Write one complete HTML page about: [Dictated Text]. Put `<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">` in the head. Use plain semantic HTML, no scripts, no outside pictures. Reply with only the HTML." Ask it for a short title in a second Use Model step.
   3. "Get Contents of URL": `https://app.speck.page/v1/artifacts`, Show More, Method POST, Headers `Authorization` = `Bearer <key>`, Request Body JSON with `title` and `html`.
   4. "Get Dictionary Value" `viewUrl`, then "Open URLs".
5. **Say "Hey Siri, Speck page"** and dictate a topic. Success: the page opens at `speck.page/a/…` and is listed in the app.

What it settles: whether Siri can make a page on your phone with no app (D1), whether the Headers field and our `/v1` route work from Shortcuts (§3.4, §4), and whether Apple's cloud model writes a usable page (D2).

## 6. What would change this

- Apple documents MCP for Siri, or an extension that uses the person's MCP servers: then question 2 becomes real.
- The Developer Preview ends and custom tool intents reach App Store apps: the app route gets wider.
- Apple names Claude as a Siri extension, and the extension can use Claude's connectors: then our existing connector could work from Siri with no app.

## 7. Sources

All read on 2026-12-16 from this session (Apple's pages were reachable through the session's proxy). "No date shown" means the page has no visible date.

| | Page | Address | Page's own date |
| --- | --- | --- | --- |
| S1 | Change Siri settings on iPhone (iOS 27) | https://support.apple.com/en-us/guide/iphone/iphc28624b81abc/27/ios/27 | no date shown |
| S2 | Turn on ChatGPT on iPhone (iOS 27) | https://support.apple.com/en-us/guide/iphone/iph00fd3c8c2/27/ios/27 | no date shown |
| S3 | Apple Intelligence and Siri AI (App Intents docs) | https://developer.apple.com/documentation/appintents/apple-intelligence-and-siri-ai | no date shown |
| S4 | Siri AI Developer Preview (App Intents docs); Bringing custom actions and content to Siri | https://developer.apple.com/documentation/appintents/siri-ai-developer-preview ; https://developer.apple.com/documentation/appintents/bringing-custom-actions-and-content-to-siri | no date shown; refers to Xcode 27.3 |
| S5 | Platforms State of the Union, WWDC26 (transcript) | https://developer.apple.com/videos/play/wwdc2026/102/ | 2026-06-08 |
| S6 | Inside Apple Intelligence and Xcode: Special Presentation, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/382/ | WWDC26 (June 2026) |
| S7 | Apple aids app development with new intelligence frameworks and advanced tools (newsroom) | https://www.apple.com/newsroom/2026/06/apple-aids-app-development-with-new-intelligence-frameworks-and-advanced-tools/ | 2026-06-08 |
| S8 | Keynote, WWDC26 (transcript) | https://developer.apple.com/videos/play/wwdc2026/101/ | 2026-06-08 |
| S9 | Build intelligent Siri experiences with App Schemas, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/240/ | WWDC26 |
| S10 | Explore advanced App Intents features for Siri and Apple Intelligence, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/343/ | WWDC26 |
| S11 | Code-along: Make your app available to Siri, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/344/ | WWDC26 |
| S12 | Discover new capabilities in the App Intents framework, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/345/ | WWDC26 |
| S13 | iOS & iPadOS 27.3 Release Notes | https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27_3-release-notes | no date shown |
| S14 | iOS & iPadOS 27 Release Notes | https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27-release-notes | no date shown |
| S15 | iOS & iPadOS 27.2 and 27.4 beta Release Notes | https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27_2-release-notes ; …/ios-ipados-27_4-release-notes | no date shown |
| S16 | Apple introduces Siri AI (newsroom) | https://www.apple.com/newsroom/2026/06/apple-introduces-siri-ai-a-profoundly-more-capable-and-personal-assistant/ | June 2026 |
| S17 | Announcing Apple's next big step for Siri and iPhone, WWDC26 | https://developer.apple.com/videos/play/wwdc2026/121/ | WWDC26 |
| S18 | Get started with Siri AI on iPhone; What's new in iOS 27 | https://support.apple.com/en-us/guide/iphone/iphv6zwrg8jvfgr/27/ios/27 ; https://support.apple.com/en-us/guide/iphone/iphfed2c4091/27/ios/27 | no date shown |
| S19 | Apple Intelligence (developer); WWDC26 iOS guide | https://developer.apple.com/apple-intelligence/ ; https://developer.apple.com/wwdc26/guides/ios/ | no date shown |
| S20 | Use Siri to get answers from ChatGPT on iPhone (iOS 27) | https://support.apple.com/en-us/guide/iphone/iph0193a9d54/27/ios/27 | no date shown |
| S21 | Forums: Is MCP supported on iOS/macOS? | https://developer.apple.com/forums/thread/809361 | Dec 2025; no Apple reply |
| S22 | Forums: Adding MCP and connector support to your own Foundation Models apps | https://developer.apple.com/forums/thread/842379 | Aug to Nov 2026; one developer, no Apple reply |
| S23 | Add internal testers (App Store Connect Help) | https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers | no date shown |
| S24 | App schema domains | https://developer.apple.com/documentation/appintents/app-schema-domains | no date shown |
| S25 | createNote; Notes domain | https://developer.apple.com/documentation/appintents/appschema/notesintent/createnote ; https://developer.apple.com/documentation/appintents/app-schema-domain-notes | no date shown |
| S26 | ToolIntent; AppIntentTraits.tool | https://developer.apple.com/documentation/appintents/toolintent | no date shown |
| S27 | Orchestrating complex actions with app skills | https://developer.apple.com/documentation/appintents/orchestrating-complex-actions-with-app-skills | no date shown |
| S28 | GenerableEntity | https://developer.apple.com/documentation/appintents/generableentity | no date shown |
| S29 | Xcode Cloud | https://developer.apple.com/xcode-cloud/ | no date shown |
| S30 | Request your first API in Shortcuts on iPhone or iPad | https://support.apple.com/guide/shortcuts/request-your-first-api-apd58d46713f/ios | no date shown; links point to iOS 27 |
| S31 | Use Apple Intelligence in Shortcuts on iPhone or iPad | https://support.apple.com/guide/shortcuts/use-apple-intelligence-in-shortcuts-tpg3vrvwmclv/ios | no date shown; covers iOS 27 |
| S32 | Run shortcuts with Siri | https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios | no date shown |

Claims from outside Apple, cited only as claims: chatforest.com ("system-wide MCP" in iOS 27; no Apple source given); MacRumors, 9to5Mac, Macworld, The Next Web (Siri "Extensions" for Claude, Gemini and ChatGPT, from Bloomberg's Mark Gurman and from code in betas).

## 8. What I could not read or verify

- Developer documentation pages were read as Apple's own JSON data behind the page; WWDC session pages and support pages as HTML. The forum threads needed a different fetch (the plain request was sent to a "verify human" page); I read them through a page-reading tool, which gives a summary with quotes.
- Apple Support rate-limited requests (HTTP 429) once; a slower retry worked.
- Release notes and documentation pages carry no date of their own.
- Not found on any Apple page: a length limit for intent `String` parameters; whether Get Contents of URL has a Headers field; whether internal TestFlight builds need any review; the context size of Apple's on-device and cloud models; whether a Siri extension can use the assistant's connectors.
- I have no iPhone and no Mac. Nothing here was tried on a device.
