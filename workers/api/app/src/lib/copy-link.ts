import type { PageData } from "@/lib/api";

/**
 * The link Copy link puts on the clipboard (T-0188), or null when the page has none (archived, removed). A public page's is its public
 * address; every other published page's is the app's page view, which opens only for a signed-in person with access. Never an invite link.
 */
export function linkOf(page: Pick<PageData, "id" | "state" | "visibility" | "openUrl">): { url: string; isPublic: boolean } | null {
  if (page.state !== "published") return null;
  if (page.visibility === "public" && page.openUrl !== null) return { url: page.openUrl, isPublic: true };
  return { url: `${window.location.origin}/pages/${page.id}`, isPublic: false };
}

/** A named page's short address (T-0246) as it is shown, without the scheme, or null. */
export const shortAddressOf = (page: Pick<PageData, "domain" | "shortName">): string | null => (page.domain && page.shortName ? `${page.domain}/${page.shortName}` : null);

/** Copies a short address inside the click that calls it, and says how it went. */
export function copyShortAddress(page: Pick<PageData, "domain" | "shortName" | "state" | "visibility">, say: (ok: boolean, text: string) => void): void {
  const address = shortAddressOf(page);
  if (address === null) return;
  const url = `https://${address}`;
  const done = (ok: boolean) =>
    say(ok, !ok ? `The address could not be copied here. Select it and copy it yourself: ${url}` : page.state === "published" && page.visibility === "public" ? "Short address copied." : "Short address copied. It opens only while the page is public.");
  try {
    void navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
  } catch {
    done(false);
  }
}

/** What the screen's notice says after the copy, in words that tell the two links apart; when the browser refused, the link is in the words to select. */
export function copiedWords(link: { url: string; isPublic: boolean }, ok: boolean): string {
  if (!ok) return `The link could not be copied here. Select it and copy it yourself: ${link.url}`;
  return link.isPublic ? "Public link copied. Anyone with it can open the page." : "Link copied. It opens only for people with access to this page.";
}

/** Copies inside the click that calls it (the clipboard needs that) and tells `say` how it went. */
export function copyLink(page: Pick<PageData, "id" | "state" | "visibility" | "openUrl">, say: (ok: boolean, text: string) => void): void {
  const link = linkOf(page);
  if (link === null) return;
  const done = (ok: boolean) => say(ok, copiedWords(link, ok));
  try {
    void navigator.clipboard.writeText(link.url).then(() => done(true), () => done(false));
  } catch {
    done(false);
  }
}
