// T-0206: the limit on how often a page view may ask the app for its saved data. Pure: the time is given, nothing waits.
import { describe, expect, it } from "vitest";
import { stateAskCounter } from "../app/src/lib/state-limit";

describe("stateAskCounter", () => {
  it("answers 120 asks in a minute, refuses the next without counting it, and answers again as the window moves on", () => {
    const counter = stateAskCounter();
    for (let i = 0; i < 120; i++) expect(counter.allow(1000 + i)).toBe(true);
    expect(counter.allow(1500)).toBe(false);
    expect(counter.allow(60_000)).toBe(false); // the first ask (1000) is 59 s old
    expect(counter.allow(61_000)).toBe(true); // it has left the window: one place
    expect(counter.allow(61_000)).toBe(false);
    expect(counter.allow(200_000)).toBe(true); // all gone
  });
});
