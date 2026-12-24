// spectral-api's real entry for the browser test of the assistant's screen (T-0264), with what a local run cannot give: the model
// stand-in as the `ai` binding of a chat's object. It never reaches Cloudflare: the stack runs the API on a config without the binding.
import worker, { AgentChat as Chat, ViewResolver } from "../../../api/src/index.ts";
import { answer, modelStandIn } from "../../../api/test/model-standin.ts";

export { ViewResolver };
export default worker;

const PAGE_TITLE = "Camping trip";
const list = { title: PAGE_TITLE, items: [{ text: "Tent" }] };
// The first answer picks the template and fills it; every later one is a change to that data (the last one repeats).
const model = modelStandIn(
  answer(JSON.stringify({ template: "list", data: list })),
  answer(JSON.stringify({ ...list, items: [{ text: "Tent" }, { text: "Torch" }] })),
);

export class AgentChat extends Chat {
  constructor(ctx, env) {
    super(ctx, { ...env, AI: model });
  }
}
