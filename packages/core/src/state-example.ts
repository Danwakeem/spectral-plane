// The example in the tool descriptions of publish_artifact and set_state (R-0007 §4.2, §6): what a
// page's script does to read and change its own state. The platform injects nothing, so a page
// needs these lines itself. A page's own button saves for visitors only when the owner allowed it in the app (T-0148). browser-test/state.test.mjs runs this very text in Chromium.
export const STATE_PAGE_EXAMPLE = `<p id="out">loading</p><p id="view"></p><button id="take" hidden>Take it</button>
<a id="signin" target="_top" hidden>If you can edit this page, open it in Spectral Plane</a>
<script>
  // The page's own address for its state: /s/ and the last part of its own path (its link id).
  const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
  let seq = 0;
  async function show() {
    const response = await fetch(address);
    if (!response.ok) { out.textContent = "no state"; return; } // a failed request is "no state"
    const state = await response.json();
    // visitorsCanChange says whether this view may save: false on the public link until the owner allows visitors, then the page is view only.
    take.hidden = !state.visitorsCanChange;
    if (!state.visitorsCanChange) view.textContent = "View only";
    // On its own link (/a/<link id>) a view-only page offers the way into the app, where whoever may edit it can change it. _top: this window.
    const [, a, linkId] = location.pathname.split("/");
    if (a === "a" && linkId) signin.href = "https://app.speck.page/open/" + linkId;
    signin.hidden = state.visitorsCanChange || !signin.href;
    const slot = state.slots.wish;
    if (slot) { seq = slot.seq; out.textContent = String(slot.value.text); } // textContent, never innerHTML
  }
  take.onclick = async () => {
    // baseSeq: the slot's seq as last read. A 409 means someone changed it first.
    const response = await fetch(address, { method: "POST", body: JSON.stringify({ key: "wish", value: { text: "taken" }, baseSeq: seq }) });
    if (response.status === 409) out.textContent = "someone changed it first";
    else await show();
  };
  show();
</script>`;
