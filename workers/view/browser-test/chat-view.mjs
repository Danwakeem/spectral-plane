// What a person presses in the chat view (page-preview.html, T-0277), shared by the browser tests that drive it. `shown.view` is the
// locator of the view's document. Each waits on the view itself, never a delay.
export async function menu(shown, item) {
  await shown.view.locator("#more").click();
  await shown.view.locator(item).click();
}
export async function reload(shown) {
  await menu(shown, "#menu-reload");
  await shown.view.locator("#menu-reload:not([disabled])").waitFor({ state: "attached" });
}
/** A thread opened in the sheet, by name from the Comments list. */
export async function openThread(shown, number) {
  await menu(shown, "#menu-list");
  await shown.view.locator(`[data-row="${number}"]`).click();
  await shown.view.locator(`.thread[data-thread="${number}"].current`).waitFor();
}
export const toggleResolved = (shown) => menu(shown, "#menu-resolved");
export const toggleBubbles = (shown) => menu(shown, "#menu-bubbles");
/** The menu's "Comments (N)": N open threads. */
export const openCount = (shown, n) => shown.view.locator("#menu-list").filter({ hasText: `Comments (${n})` }).waitFor({ state: "attached" });
