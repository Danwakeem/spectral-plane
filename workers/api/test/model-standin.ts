// The stand-in for the `ai` binding (T-0257), as browser-standin.ts is for Browser Run: it answers with a scripted text and a neuron
// count, or fails. It never touches the network, and no test, local run or smoke calls a model: Workers AI has no local simulation, so
// the tests' copy of the config has no `ai` binding. A test passes one in a copy of `env`.

export interface ModelCall {
  model: string;
  inputs: { messages: { role: string; content: string }[]; [key: string]: unknown };
  /** Everything `run` was given, to show that no options (and so no gateway) went with it. */
  args: unknown[];
}
export interface ModelStandIn {
  /** Every call, in order. */
  calls: ModelCall[];
  run(...args: unknown[]): Promise<unknown>;
}

/** An answer in the chat-completions shape the trial recorded (R-0029). `neurons: null` reports no figure. */
export const answer = (content: string, neurons: number | null = 20) => ({
  object: "chat.completion",
  choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  usage: { prompt_tokens: 300, completion_tokens: 200, ...(neurons === null ? {} : { neurons }) },
});

/** Answers in order; the last one repeats. An Error is thrown instead of returned. */
export function modelStandIn(...answers: unknown[]): ModelStandIn {
  const self: ModelStandIn = {
    calls: [],
    async run(...args) {
      self.calls.push({ model: args[0] as string, inputs: structuredClone(args[1]) as ModelCall["inputs"], args });
      const next = answers[Math.min(self.calls.length, answers.length) - 1];
      if (next === undefined) throw new Error("the stand-in has no answer");
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return self;
}

/** As the Worker's `Env` has it. */
export const asAi = (model: ModelStandIn) => model as unknown as Ai;
