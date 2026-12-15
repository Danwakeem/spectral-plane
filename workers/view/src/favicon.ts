// The favicon speck.page shows for a page that names no icon of its own (T-0112; the founder, 2026-12-15): the planet of
// docs/brand/prism-orbit.svg, planet and rings only, as the app's top bar draws it (workers/api/app/src/components/planet.tsx).
// Served by the viewer at /favicon.svg and /favicon.ico; nothing is added to any page for it, so a page's own icon still wins.
// The icon is data in the code: no storage, no asset directory, nothing a request can change.

export const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="9 12.5 78 78" shape-rendering="crispEdges"><defs><path id="r" d="M9 59h3v-4h4v-4h6v-3h5v3h-4v4h-5v4h-3v4h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-5h6v8h-4v5h-7v4h-9v4H57v4H46v4H34v3H21v1h-8v-3H9z"/></defs><use href="#r" fill="#7854ae" transform="rotate(180 48 51.5)"/><g transform="translate(4 1)"><path fill="#592e94" d="M34 26h20v4h8v4h4v8h4v17h-4v8h-4v4h-8v4H34v-4h-8v-4h-4v-8h-4V42h4v-8h4v-4h8z"/><path fill="#9663df" d="M34 27h20v4h8v4h4v15h-7v4h-9v4H36v-4H25v-5h-6v-7h4v-8h4v-4h7z"/><path fill="#d89cfa" d="M34 30h17v4h-6v4H32v4h-8v-5h4v-4h6z"/><path fill="#bd80ee" d="M43 42h19v4H51v4H37v-4h6zM52 66h9v3h-9z"/></g><use href="#r" fill="#fa8caa"/><path fill="#ffcfac" d="M15 63h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-4h3v7h-4v4h-8v4h-9v4H53v4H42v3H31v2H15z"/><path fill="#9ff1ee" d="M27 66h15v-2h11v-3h10v-4h9v-4h7v2h-7v4h-9v4H53v3H42v2H27z"/></svg>';

// An ICO of two PNGs (32 and 64 pixels), the same planet drawn with sharp's nearest-neighbour resize, for browsers that ask for /favicon.ico first.
const FAVICON_ICO_BASE64 =
  "AAABAAIAICAAAAEAIABCAQAAJgAAAEBAAAABACAAyAEAAGgBAACJUE5HDQoaCgAAAA1JSERSAAAAIAAAACAIBgAAAHN6evQAAAAJcEhZcwAAEiwAABIsAUzZQr4AAAD0SURBVFjD7ZYxCgJBDEX3RJ7GxtpLWHoAS7ES7EW8wZ7B1s4bLNhuMxIh8A3JJBGWhWUCv1vmvcxklum6Vq1aJeu0fZValimAgOd5NOPJ7Nb3wkmBM1DMZnX8BsFpgRrcE+BoAuVxK+PhWlICEVh0LmYTIDDHFKBziy7e7wczchaw8+oceAIeUAa7DgnQBxRLxBOQQISGwAzPHEWtY3fgEEyGDLcSBWIjPAOuAM9AVgDXoFzew09MAexcno8lEO3Y7RwFrNugwRiIEK3jlIAF0rbX2mIrof9+BOIB5bX8W0A7ikikwCRvA09i8hfR7AKtWi2uPpXfbmHsq3asAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAACXBIWXMAACRXAAAkVwEKohbLAAABeklEQVR42u2asQ3CMBBFMxHT0FCzBCUDUCIqJHqE2IAZaOnYIBJtGiMKUOScnfhsH774f+mXRPnvLvicuGkgCIIgCIIgCIIyaLXYmxirB3BYP02MAUBLm7sCPI4dy9/fq3g8cgJQ0R0lAtgsr8blbKFzhqXcfxx8gWcLoO8QAElgaATQ7c4DRwPghv4HAHO//JwdQIpQAJB4YKoSQD90NIDUN33btlF2LYkAUCMAV1A78Mfs9V8ybOj1RQDYQ4RWAMHBXZNUiQCoaS96+nMB8O0CcwAYqzLV6uyZnyJHvZSQXOtDAbAr7do4lABgrL1Pr3ZgFQCmVJcCYN8PGwAV2N5McF9tSwJgvyusFoCv5e1/Ty6AqeHsgNS1qBbvOxjAWOVLA5D8a1IIAC4MCQDsfT13UooNF7KM2S2eHUBIKOn2LhZAiur6KgwAkgCmekqgFOHEzhGUBsC3WxQHkPMUCBfAbI7BqD8+Uz0AHJICAACAIAiCIAiCIEiX3n5MjYcl7KwuAAAAAElFTkSuQmCC";

/** The ICO's bytes. */
export function faviconIco(): Uint8Array {
  return Uint8Array.from(atob(FAVICON_ICO_BASE64), (c) => c.charCodeAt(0));
}
