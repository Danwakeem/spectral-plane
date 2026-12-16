// The example in the tool descriptions of publish_artifact and set_state (R-0007 §4.2, §6): what a
// page's script does to read and change its own state. The platform injects nothing, so a page
// needs these lines itself. A page's own button saves for visitors only when the owner allowed it in the app (T-0148). browser-test/state.test.mjs runs this very text in Chromium.
export const STATE_PAGE_EXAMPLE = `<p id="out">loading</p><p id="view"></p><button id="take" hidden>Take it</button>
<script>
  // The page's own address for its state: /s/ and the last part of its own path (its link id).
  const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
  let seq = 0;
  async function show() {
    const response = await fetch(address);
    if (!response.ok) { out.textContent = "no state"; return; } // a failed request is "no state"
    const state = await response.json();
    // visitorsCanChange is false until the page's owner allows visitors to change its data: then the page is view only.
    take.hidden = !state.visitorsCanChange;
    if (!state.visitorsCanChange) view.textContent = "View only";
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
