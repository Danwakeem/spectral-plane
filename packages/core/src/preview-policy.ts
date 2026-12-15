// The policy a page is held to inside the chat (R-0015 §3, way B): the viewer's own, less the two directives
// a <meta> cannot carry. It is built from the viewer's constant, imported and never copied, so that the two
// cannot drift apart.
import { CSP, IMAGE_SOURCE, SDK_SOURCE, STATE_SOURCE } from "../../../workers/view/src/header-constants";

/** The directives of the viewer's policy that a <meta> element cannot carry (`sandbox` becomes the frame's attribute). */
const NOT_IN_A_META = ["sandbox", "frame-ancestors"];

/** The viewer's policy for a page on `origin` (like `https://speck.page`), less `sandbox` and `frame-ancestors`. */
export function previewPolicy(origin: string): string {
  return CSP.split("; ")
    .filter((directive) => !NOT_IN_A_META.includes(directive.split(" ")[0]!))
    .join("; ")
    .replaceAll(SDK_SOURCE, origin + "/_sdk/")
    .replaceAll(STATE_SOURCE, origin + "/s/")
    .replaceAll(IMAGE_SOURCE, origin + "/i/");
}
