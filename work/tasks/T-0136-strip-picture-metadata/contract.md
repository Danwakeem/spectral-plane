---
id: T-0136
title: A picture made small keeps no location data
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
T-0132 turned picture shrinking on (`IMAGE_SHRINK = { on: true }`, merged as `e1c5691`). Its production deploy on 2026-12-16 failed the post-deploy smoke and rolled back by itself:

    smoke: ok: image: add a photo
    smoke: FAIL: image: made small: the picture served still holds GPS data

So Cloudflare Images did answer on the Free plan (the photo came back at most 500,000 bytes and 1,600 pixels a side; those checks come first in `scripts/smoke` and passed), but the JPEG it returned still held the photo's GPS values. The comment in `workers/api/src/images.ts` says Cloudflare's default discards them; for the Workers binding that is not what production does, and the binding's types (`ImageTransform`, `ImageOutputOptions` in `@cloudflare/workers-types`) have no `metadata` option to ask for it. Main cannot deploy until this is fixed.

Make it not depend on Cloudflare: remove the metadata ourselves from what the shrinker hands back.

Read first: `AGENTS.md`; `workers/api/src/images.ts`; the part of `packages/core/src/capabilities.ts` that adds a picture and uses the `ImageShrinker`; `scripts/smoke` lines about 1092 to 1195 (the "made small" and "small photo" steps and their fixtures in `workers/api/smoke-test/fixtures/`); `workers/api/test/images.test.ts`.

## Scope
- **A pure function in `packages/core`** (no dependency), for example `stripJpegMetadata(bytes: Uint8Array): Uint8Array`. It walks the JPEG's segments before the start of scan and:
  - drops every APP1 segment (Exif, XMP), APP13 (Photoshop/IPTC) and COM (comments), and any other APPn that is not needed to draw the picture;
  - keeps what drawing needs: APP0 (JFIF), APP2 (ICC colour profile), APP14 (Adobe colour transform), and every non-APP segment (tables, frame, scan, restart interval), and everything from the start of scan on, byte for byte;
  - **keeps the orientation and nothing else from Exif:** if the dropped Exif held an Orientation tag (0x0112 in IFD0) with a value 2 to 8, write one minimal Exif APP1 holding only that tag, so a browser draws the picture the same way round as before the strip. No other tag survives (no GPS IFD, no maker notes, no thumbnails, no dates, no camera).
  - given bytes that are not a JPEG it can walk (wrong start, a segment that runs past the end), returns the input unchanged: it never throws and never makes a picture unreadable.
- **Where it runs:** in the capability, on every JPEG the shrinker returns (whether Images resized it or handed it back as it came), before it is stored. So it covers any shrinker, and the adapter stays thin (AP-009). Other output formats: check from Cloudflare's documentation and the types what the shrinker can return here; if only JPEG can carry metadata out of it, say so in the code comment; do not guess.
- **Not in scope:** a picture stored as sent without going through the shrinker (its bytes stay exactly as sent, as documented today). Say in `result.md` whether such a JPEG can still carry GPS, as a decision for the founder; do not change it here.
- **Fix the comment** in `images.ts` that claims Cloudflare's default discards the metadata, and the same claim wherever T-0132 wrote it (`workers/api/README.md`, `infra/MANUAL.md`): say what production showed and that we strip it ourselves.
- **Tests:** unit tests of the function with the two GPS fixtures (the GPS marks the smoke looks for are gone; the frame size is the same; the bytes from the start of scan are identical; orientation 6 in, orientation 6 out and nothing else in the Exif; no Exif in, no Exif out; garbage in, same garbage out; a truncated JPEG in, unchanged out). One test in `workers/api/test/images.test.ts` with a stand-in shrinker that returns a JPEG still holding GPS: the picture the viewer route then serves holds none. If a fixture with an orientation tag is needed, build it in the test from an existing fixture's bytes rather than adding a camera photo.
- **Smoke:** the "made small" step already checks this in production; leave it judging. The "small photo" step may now be judged the same way if the function makes it certain; say what you did.
- No call to Cloudflare Images, no paid product, nothing activated (AP-025). No timers.

## Threat model
- **What is protected:** what the public viewer serves. A picture on a public page must not tell the world where a photo was taken.
- **Leak by a kept segment:** GPS lives in the Exif GPS IFD, and location can also sit in XMP (a second APP1) and IPTC (APP13). All three go.
- **A crafted JPEG:** segment lengths come from the file. The walk must bound every read by the buffer's length, cannot loop forever on a zero or short length, and returns the input unchanged on anything it cannot walk.
- **A broken picture:** the strip must never turn a readable picture into an unreadable one; from the start of scan the bytes are untouched.
- **Availability:** if Images does not answer, behaviour is as before T-0136.

## Acceptance criteria
1. A JPEG that comes back from the shrinker with GPS in Exif, XMP or IPTC is stored and served without it, whatever Cloudflare's defaults are.
2. The picture draws the same: same size, same pixels, same way round (orientation kept), colour profile kept.
3. Input that is not a walkable JPEG comes back unchanged and nothing throws.
4. A picture that does not go through the shrinker is stored exactly as before.
5. `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `scripts/deploy-guard .`, `scripts/work-check lint` pass; the docs no longer claim Cloudflare strips the data.

## Budget / stopping condition
About 70 tool steps. Stop and report if the fix seems to need a call to a Cloudflare product from a test, a new dependency, or a change to what an as-sent picture stores.
Review rounds: 2
