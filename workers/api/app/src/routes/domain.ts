// The changes the domain card makes (T-0260). No screen: the card submits here through a fetcher, and the router then reads the screen it is
// on again. The outcome is words only when something is to be said beyond what the card itself then shows.
import type { ActionFunctionArgs } from "react-router";
import type { Outcome } from "@/components/list-row";
import { checkDomain, connectDomain, heldWords, removeDomain, setDomainListAll, type Change } from "@/lib/api";

const NOT_DONE = "Nothing was changed. Please try again.";

export async function action({ request }: ActionFunctionArgs): Promise<Outcome | null> {
  const form = await request.formData();
  const csrf = String(form.get("csrf") ?? "");
  const space = form.get("space") === null ? null : String(form.get("space"));
  const intent = form.get("intent");
  let done: Change;
  try {
    done =
      intent === "connect"
        ? await connectDomain(csrf, String(form.get("hostname") ?? ""), space)
        : intent === "remove"
          ? await removeDomain(csrf, space)
          : intent === "list-all"
            ? await setDomainListAll(csrf, form.get("listAll") === "true", space)
            : await checkDomain(csrf, space);
  } catch {
    return { ok: false, message: NOT_DONE };
  }
  if (!done.ok) return { ok: false, message: done.code === "held" ? heldWords("Nothing was changed", "change a domain") : (done.message ?? NOT_DONE) };
  return intent === "remove" ? { ok: true, message: "The domain was removed, and nothing is served there now. You can delete its DNS record too." } : null;
}
