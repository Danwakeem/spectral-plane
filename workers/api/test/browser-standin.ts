// The stand-in for the `browser` binding (T-0110): what tests use in place of Browser Run. It returns a fixed JPEG, reports
// browser time in the header Cloudflare's answer carries, and can answer a limit or fail. It never touches the network, and no
// test calls Browser Run. A test sets `env.BROWSER` to one of these, or passes it in a copy of `env`.

/** The smallest bytes that start like a JPEG file (FF D8 FF) and end like one (FF D9). */
export const FIXED_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

export interface StandInCall {
  action: string;
  options: any;
}
export interface StandIn {
  /** Every call, in order. */
  calls: StandInCall[];
  /** What the next calls answer; the default is the fixed JPEG with 2,000 ms reported. */
  answer: (call: StandInCall, n: number) => Response | Promise<Response>;
  quickAction(action: string, options: unknown): Promise<Response>;
}

export const okAnswer = (ms: number | null = 2000) =>
  new Response(FIXED_JPEG.slice(), { headers: { "Content-Type": "image/jpeg", ...(ms === null ? {} : { "X-Browser-Ms-Used": String(ms) }) } });
export const limitAnswer = () => Response.json({ success: false, errors: [{ code: 2001, message: "Browser time limit exceeded for today" }] }, { status: 429 });

export function standIn(answer: StandIn["answer"] = () => okAnswer()): StandIn {
  const self: StandIn = {
    calls: [],
    answer,
    async quickAction(action, options) {
      const call = { action, options };
      self.calls.push(call);
      return await self.answer(call, self.calls.length);
    },
  };
  return self;
}

/** As the Worker's `Env` has it. */
export const asBinding = (browser: StandIn) => browser as unknown as BrowserRun;
