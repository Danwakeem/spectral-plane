// The one place that calls a model (T-0257, R-0029 §5). What may be asked, the count, the caps and the guards are the core's
// (AP-009); this writes the request, makes the call through the `AI` binding and reads the answer. Nothing calls it yet.
// NOTHING of the request, the answer or the person's words is logged, and no AI Gateway is named: a gateway set to unified billing
// spends prepaid credits.
import {
  ASSISTANT_MODEL,
  checkModelRequest,
  checkPageTemplateData,
  guardTemplateData,
  MODEL_CAP,
  personsDay,
  reserveModelCall,
  settleModelCall,
  type ObjectSchema,
  type Result,
  type Schema,
} from "@spectral/core";
import type { Env } from "./env";
import { artifactStore } from "./store";

type Message = { role: "system" | "user" | "assistant"; content: string };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A schema as one compact line of types, the form R-0029 tried: `{title: text<=100, date (optional): YYYY-MM-DD}`. */
export function shape(schema: Schema): string {
  switch (schema.type) {
    case "boolean":
      return "true|false";
    case "integer":
    case "number":
      return `${schema.type === "integer" ? "int" : "number"} ${schema.minimum}-${schema.maximum}`;
    case "string":
      if (schema.format) return { date: "YYYY-MM-DD", time: "HH:MM", uri: "https-or-mailto-url" }[schema.format];
      return schema.enum ? schema.enum.map((value) => `"${value}"`).join("|") : `text<=${schema.maxLength}`;
    case "array":
      return `[${shape(schema.items)}] ${schema.minItems ?? 0}-${schema.maxItems} items`;
    case "object":
      return `{${Object.entries(schema.properties)
        .map(([key, child]) => {
          const about = child.description && !["YYYY-MM-DD", "24-hour HH:MM"].includes(child.description) ? ` (${child.description})` : "";
          return `${key}${schema.required.includes(key) ? "" : " (optional)"}: ${shape(child)}${about}`;
        })
        .join(", ")}}`;
  }
}

function systemPrompt(schema: ObjectSchema, today: string): string {
  return `You make a web page by filling a template with data. Today is ${WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()]} ${today}.
Reply with one JSON object and nothing else: no code fence, no commentary.
Use the facts in the request. Never make up names, addresses, dates, prices or links the person did not give. Write the other content (descriptions, ideas, questions) yourself, enough to make the page useful.
A date without a year means the next such date after today. Fill a link field only with an address that is written in the request.
The object's shape. A field marked (optional) may be left out: leave it out if you have nothing real for it. A field's name is exactly the word before any space:
${shape(schema)}`;
}

/** An upper bound of a request's input tokens: its UTF-8 bytes, and the chat format's own. */
export const inputBound = (messages: readonly Message[]) =>
  MODEL_CAP.overheadTokens + messages.reduce((sum, m) => sum + new TextEncoder().encode(m.content).byteLength, 0);

const failure = (code: "unavailable" | "invalid_request", message: string): Result<never> => ({ ok: false, error: { code, message } });
const unavailable = () => failure("unavailable", "The assistant did not answer. Try again in a few minutes; if it keeps failing, today's free use may be used up (it resets at 00:00 UTC).");
const unusable = () => failure("invalid_request", "The assistant could not make that page from your words. Ask for less at once, or say plainly what should be on it: a title, the dates, the items.");

/** One reserved call: the answer's text, or why there is none. Counted whatever happens after the reservation. */
async function ask(env: Env, ai: Ai, accountId: string, messages: Message[], newPage: boolean, now: Date): Promise<Result<string>> {
  const store = artifactStore(env);
  const reserved = await reserveModelCall({ accountId, inputTokens: inputBound(messages), newPage }, { store, now });
  if (!reserved.ok) return reserved;
  const { callId } = reserved.value;
  // A count that cannot be settled keeps the worst case, which is the safe figure: the answer is still used.
  const settle = (outcome: { neurons?: unknown; failed?: boolean }) => settleModelCall({ callId, ...outcome }, { store }).catch(() => {});
  // Read with care: the binding's real answer has not been seen, and its types have no neuron figure.
  let answer: { choices?: { message?: { content?: unknown } }[]; usage?: object } | undefined;
  try {
    // Two arguments only: no options, so no gateway. Thinking is off, or it would spend the output tokens.
    answer = await ai.run(ASSISTANT_MODEL, {
      messages,
      max_completion_tokens: MODEL_CAP.maxOutputTokens,
      temperature: 0.4,
      chat_template_kwargs: { enable_thinking: false },
    });
  } catch {
    // The error's words are neither kept nor shown: they can quote the request.
    await settle({ failed: true });
    return unavailable();
  }
  await settle({ neurons: (answer?.usage as { neurons?: unknown } | undefined)?.neurons });
  const content = answer?.choices?.[0]?.message?.content;
  return { ok: true, value: typeof content === "string" ? content : "" };
}

/** The text without a code fence around it. Plain string steps: a model that repeats itself must not cost more than the text is long. */
function unfenced(text: string): string {
  const whole = text.trim();
  if (whole.length < 6 || !whole.startsWith("```") || !whole.endsWith("```")) return whole;
  // The language named after the opening fence, if any.
  let start = 3;
  while (start < whole.length - 3 && /[\w-]/.test(whole[start]!)) start++;
  return whole.slice(start, -3);
}

/** The answer's data if the template accepts it, else what to say to the model. */
function read(templateId: string, text: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced(text));
  } catch {
    return { ok: false as const, errors: ["the answer is not one complete JSON object"] };
  }
  return checkPageTemplateData(templateId, parsed);
}

/**
 * "Make this template's data from these words", for this account: checked and guarded data, or a refusal to show the person.
 * At most two calls: the second only when the first answer is not the template's data. `droppedLinks` are the addresses taken out.
 * `localDate` (YYYY-MM-DD) is the person's own date, if the caller knows it (`personsDay`).
 */
export async function makeTemplateData(
  env: Env,
  input: { accountId: string; templateId: string; words: string; localDate?: string },
  now: Date = new Date(),
): Promise<Result<{ templateId: string; data: Record<string, unknown>; droppedLinks: string[] }>> {
  const request = checkModelRequest(input);
  if (!request.ok) return request;
  const { accountId, template, words } = request.value;
  // No binding: nothing can be sent, so nothing is counted.
  const ai = env.AI;
  if (!ai) return unavailable();
  const today = personsDay(input.localDate, now);

  const messages: Message[] = [
    { role: "system", content: systemPrompt(template.schema, today) },
    { role: "user", content: words },
  ];
  const first = await ask(env, ai, accountId, messages, true, now);
  if (!first.ok) return first;
  let checked = read(template.id, first.value);
  if (!checked.ok) {
    const repair: Message[] = [
      ...messages,
      { role: "assistant", content: first.value },
      { role: "user", content: `That answer was not accepted. Fix these and reply with the whole JSON object again, nothing else:\n- ${checked.errors.join("\n- ")}` },
    ];
    // An answer too long to send back is not repaired.
    if (inputBound(repair) > MODEL_CAP.maxInputTokens) return unusable();
    const second = await ask(env, ai, accountId, repair, false, now);
    if (!second.ok) return second;
    checked = read(template.id, second.value);
    if (!checked.ok) return unusable();
  }
  const guarded = guardTemplateData(template.id, checked.data, words, today);
  return guarded.ok
    ? { ok: true, value: { templateId: template.id, data: guarded.data, droppedLinks: guarded.droppedLinks } }
    : failure("invalid_request", guarded.message);
}
