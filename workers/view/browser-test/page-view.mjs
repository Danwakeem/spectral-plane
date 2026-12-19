// The toolbar of the page view (T-0180) as the browser tests use it: the comments toggle and the "More" menu.
/** Open the comments (a panel on a wide screen, a sheet on a phone) if they are closed. */
export async function openComments(p) {
  const toggle = p.getByRole("button", { name: /^Comments \(\d+\)$/ });
  await toggle.waitFor({ state: "visible" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await p.locator('section[aria-label="Comments"]').waitFor({ state: "visible" });
}
/** Close the comments again with the toggle (wide screen). */
export async function closeComments(p) {
  const toggle = p.getByRole("button", { name: /^Comments \(\d+\)$/ });
  if ((await toggle.getAttribute("aria-expanded")) === "true") await toggle.click();
}
/** The menu of less used controls, opened; returns the menu. */
export async function openMenu(p) {
  await p.getByRole("button", { name: "More", exact: true }).click();
  const menu = p.getByRole("menu");
  await menu.waitFor({ state: "visible" });
  return menu;
}
/** Press one item of the menu (it closes). */
export async function pressMenu(p, name) {
  const menu = await openMenu(p);
  await menu.getByRole("menuitem", { name }).click();
}
/** Put one of the menu's switches ("Show bubbles", "Show resolved") on or off; the menu stays open, so it is closed after. */
export async function setSwitch(p, name, on) {
  const menu = await openMenu(p);
  const item = menu.getByRole("menuitemcheckbox", { name });
  if (((await item.getAttribute("aria-checked")) === "true") !== on) await item.click();
  await p.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
}
