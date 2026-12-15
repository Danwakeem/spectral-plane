// The Account page and the flows behind it (R-0012 §4, A2, A5, A6; T-0091): the ways a person signs in, add one,
// remove one, the notice that a way was added because its address matched, and the switch. A fourth adapter beside
// app.ts's others: it parses a form, calls a capability of the core, and shows the outcome in words chosen by a fixed
// key (AP-009). Every rule is in packages/core/src/capabilities.ts; nothing here decides who gets into an account.
//
// No script, no inline style. Nothing here is logged: not the code, the state, the binding, the session or the token.
import {
  PROVIDER_LABELS,
  initialsOf,
  readPicture,
  removePicture,
  setPictureFromProvider,
  addWay,
  checkAddWay,
  checkOffer,
  JOINED_WAY_HOLD_DAYS,
  dismissWayNotice,
  listMyWays,
  otherAccountWords,
  removeWay,
  same,
  setDisplayName,
  setMatching,
  startAddWay,
  type MyWay,
  type SignInProviderId,
  type Session,
} from "@spectral/core";
import {
  HOP,
  SAME_ORIGIN_POSTS,
  alert,
  SESSION,
  STATE,
  cookie,
  cookieOf,
  esc,
  formOf,
  hopPage,
  html,
  nonceOf,
  noSession,
  noState,
  notFound,
  personContext,
  picture,
  randomHex,
  redirect,
  refusedPage,
  sessionCookie,
  sessionOf,
  stateCookie,
  top,
} from "./app";
import type { Env } from "./env";
import { icon, type IconName } from "./icons";
import { isGuestFlagEnabled } from "./flags";
import { keepPicture, profilesOn } from "./profile";
import { agentGrants } from "./oauth";
import { providers, type SignInProvider } from "./providers";

/** The second short cookie of an attempt to add a way: a hash of the session's secret, the state and the provider. */
export const LINK = "__Host-link-bind";
const LINK_SECONDS = 600;
// Lax, like the state cookie: the provider's redirect back is a cross-site navigation and must carry it. The session
// cookie is Strict and does not come with that first request (see `finishAddWay`).
export const linkCookie = (binding: string) => cookie(LINK, binding, LINK_SECONDS, "Lax");
export const noLink = () => cookie(LINK, "", 0, "Lax");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""}`;
const dayOf = (iso: string) => `${day(iso)} ${iso.slice(0, 4)}`;

const labelOf = (id: string | null): string | null => (id !== null && Object.hasOwn(PROVIDER_LABELS, id) ? PROVIDER_LABELS[id as SignInProviderId] : null);

/** What the Account page says after an action: only these words, chosen by a fixed key. `label` is a provider's, from a fixed table. */
function resultWords(done: string, label: string | null, id: string | null): { text: string; error: boolean } | null {
  const named = label ?? "That";
  switch (done) {
    case "added":
      return { text: `${named} was added. You can now sign in with it too, and it opens this account.`, error: false };
    case "absorbed":
      return { text: `${named} was added. It had an account of its own with nothing in it, which is now part of this one.`, error: false };
    case "already":
      return { text: `${named} is already one of the ways you sign in here.`, error: false };
    case "refused":
      return { text: label !== null && id !== null ? otherAccountWords(id as SignInProviderId) : "That account already signs in to a different account here.", error: true };
    case "has":
      return { text: `This account already has a ${named} way to sign in, so no second one was added. Remove it first to add another.`, error: true };
    case "add-failed":
      return { text: "Nothing was added: the sign-in did not complete, or it was not started from this page. Please try again from Add.", error: true };
    case "add-unreachable":
      return { text: `${named} did not answer. Nothing was added. Please try again in a moment.`, error: true };
    case "add-unavailable":
      return { text: "Nothing was added: this account could not be checked just now. Please try again in a moment.", error: true };
    case "removed":
      return { text: `${named} was removed. It no longer signs in to this account, and your other sessions were ended.`, error: false };
    case "last":
      return { text: "Nothing was removed: that is the only way you can sign in.", error: true };
    case "house":
      return { text: "Nothing was removed: this way cannot be removed from this account.", error: true };
    case "none":
      return { text: "Nothing was changed: that way is not one of yours.", error: true };
    case "held":
      return { text: `Nothing was removed: a way was added to this account because its address matched less than ${JOINED_WAY_HOLD_DAYS} days ago, and this session did not sign in with a way that was here before it, so it cannot remove another way yet. Sign in with an older way to remove it, or wait.`, error: true };
    case "matching-held":
      return { text: `Nothing was changed: a way was added to this account because its address matched less than ${JOINED_WAY_HOLD_DAYS} days ago, and this session did not sign in with a way that was here before it, so it cannot turn matching on yet.`, error: true };
    case "matching-locked":
      return { text: "Matching stays off: a way that was added because its address matched was removed from this account, and that cannot be undone.", error: true };
    case "matching-on":
      return { text: "New sign-ins that have your verified address will be added to this account.", error: false };
    case "matching-off":
      return { text: "New sign-ins that have your verified address will not be added to this account.", error: false };
    case "dismissed":
      return { text: "The notice was dismissed.", error: false };
    case "name-saved":
      return { text: "Your name was saved. Comments and the top of each page now use it.", error: false };
    case "picture-saved":
      return { text: "Your picture was saved. It shows here and beside your comments in the chat view.", error: false };
    case "picture-removed":
      return { text: "Your picture was removed, and its file deleted. Your initials show instead.", error: false };
    case "name-cleared":
      return { text: "Your name was removed. The app shows the name you signed in with again, and comments say \"You\".", error: false };
    default:
      return null;
  }
}

const HOW: Record<MyWay["how"], string> = { first: "made this account", link: "added by you", email: "added because its address matched" };

/** The form with the form token, a hidden field or two, and one button. The look of the button is chosen here, never from data. */
const actionForm = (session: Session, action: string, button: string, variant: string, hidden: Record<string, string> = {}, mark?: IconName) =>
  `<form method="post" action="${action}"><input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
  Object.entries(hidden).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("") +
  `<button type="submit" class="${variant}">${mark ? icon(mark) : ""}${esc(button)}</button></form>`;

function wayRow(way: MyWay, session: Session): string {
  const remove = way.removable ? `<div class="actions">${actionForm(session, "/account/remove", `Remove ${way.label}`, "destructive-outline sm", { provider: way.provider }, "unlink")}</div>` : "";
  // This session came in through a way added by address, recently: it may not remove this older way yet (T-0094).
  const hold = way.holdUntil !== null ? `\n<p class="note">This session cannot remove it before ${esc(dayOf(way.holdUntil))}, because a way was added to this account because its address matched and you did not sign in with a way that was here before it. Sign in with an older way to remove it sooner.</p>` : "";
  return `<div class="key">
<div class="grow"><p class="name"><strong>${esc(way.label)}</strong> <span class="badge outline">${esc(HOW[way.how])}</span></p>
<p class="note">Called <strong>${esc(way.name)}</strong> when you last signed in with it. Added ${esc(dayOf(way.addedAt))}.</p>${hold}</div>
${remove}</div>`;
}

/** The providers a person can add right now: set up here, and (for Google) switched on. */
async function addable(env: Env, have: readonly string[]): Promise<SignInProvider[]> {
  const found: SignInProvider[] = [];
  for (const provider of providers) {
    if (have.includes(provider.id) || !provider.ready(env)) continue;
    if (provider.id === "google" && !(await isGuestFlagEnabled(env, "sign-in-google"))) continue;
    found.push(provider);
  }
  return found;
}

/**
 * The notice of A5, for the account's record of a way added because its address matched, until the person dismisses it: on the
 * pages a signed-in person sees, to a session that came in through a way older than the join (and to no other), whether or not
 * the way is still there. Words, and a form `POST` to dismiss.
 */
export async function wayNotices(token: string, session: Session, env: Env): Promise<string> {
  const listed = await listMyWays({ token }, personContext(env));
  const joined = listed.ok ? listed.value.joined : null;
  if (joined === null || !joined.notice) return "";
  const then = joined.present ? `Not you? Remove it on <a href="/account">Account</a>.` : `It has since been removed. Not you? Check the ways on <a href="/account">Account</a>.`;
  return (
    `<div class="ok"><p>${esc(joined.label)} was added to this account on ${esc(day(joined.at))} because its address matched. ${then}</p>` +
    `<p class="actions">${actionForm(session, "/account/dismiss", "Dismiss", "outline sm", { provider: joined.provider })}</p></div>`
  );
}

/**
 * What a person lands on after a sign-in (A5): with `joined`, once, that this way was joined by its address; with
 * `offer`, rule 4's offer, which leads through the same add flow. Words from fixed tables; nothing from the address.
 */
export async function landingNotice(token: string, session: Session, env: Env, query: URLSearchParams): Promise<string> {
  let out = "";
  const listed = await listMyWays({ token }, personContext(env));
  if (!listed.ok) return out;
  // After the person said Yes: only to a session that came in through the way that was added by address.
  if (query.get("joined") === "1") {
    const joined = listed.value.ways.find((w) => w.how === "email" && w.provider === listed.value.via);
    const others = listed.value.ways.filter((w) => w.how !== "email");
    if (joined && others.length > 0) {
      const name = others.map((w) => w.label).join(" and ");
      out += `<div class="ok"><p>${esc(joined.label)} now signs in to this account too, with the same pages and keys as your ${esc(name)} sign-in. You can remove it on <a href="/account">Account</a>.</p></div>\n`;
    }
  }
  // Rule 4's offer: its words appear only when the offer is real for this account (T-0091, N5).
  const offered = query.get("offer");
  const label = labelOf(offered);
  if (label !== null && offered !== null && !listed.value.ways.some((w) => w.provider === offered)) {
    const real = await checkOffer({ token, provider: offered }, personContext(env));
    const provider = real.ok && real.value.real ? (await addable(env, [])).find((p) => p.id === offered) : undefined;
    if (provider) {
      out += `<div class="ok"><p>Another account here has the same address and signs in with ${esc(label)}. If both are you, sign in with ${esc(label)} to make them one.</p>` +
        `<p class="actions">${actionForm(session, `/account/add/${provider.id}`, `Add ${label}`, "", {}, "plus")}</p></div>\n`;
    }
  }
  return out;
}

/** The six colours of an initials mark, chosen here by a hash of the account id, never from data (R-0017 §2.5). */
const markClass = (accountId: string) => `c${Array.from(accountId).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 6, 0)}`;

/** The picture, or the initials mark. The picture is our own route and nothing of a provider's; the letters are escaped text. */
function avatar(session: Session, shown: string): string {
  if (session.picture !== null) return `<img class="avatar" src="/account/picture/${esc(session.picture.id)}" alt="Your picture" width="48" height="48">`;
  const letters = initialsOf(shown);
  return `<span class="avatar ${markClass(session.accountId)}" aria-hidden="true">${esc(letters === "" ? "?" : letters)}</span>`;
}

/**
 * The card "Your profile" (R-0017 §2.3, T-0100, T-0102): the picture or the initials mark, the display name, and only while profiles
 * are on for this person. With no name chosen the field holds the name they signed in with, as a suggestion that Save turns into a
 * choice. A button "Use the picture from …" for each way the provider gave a picture for; "Remove picture" while there is one.
 * Every value is escaped.
 */
function profileCard(session: Session, shown: string, error: string | null, ways: readonly MyWay[]): string {
  const set = session.displayName !== null;
  const note = set
    ? "This is what comments and the top of each page call you. Agents that read your comments see it as text. Empty the field and Save to remove it."
    : `You have not chosen a name. Until you do, the top of each page shows the name you signed in with, and comments say "You". The field holds that name as a suggestion: Save to use it, or type another.`;
  const sources = ways.filter((w) => w.hasPicture);
  const buttons =
    sources.map((w) => actionForm(session, `/account/profile/picture/from/${w.provider}`, `Use the picture from ${w.label}`, "outline sm", {})).join("\n") +
    (session.picture !== null ? `\n${actionForm(session, "/account/profile/picture/remove", "Remove picture", "destructive-outline sm", {})}` : "");
  const pictureNote =
    session.picture !== null
      ? `Your picture came from ${esc(session.picture.from === "google" ? "Google" : "GitHub")}. Only you see it here and beside your comments in the chat view. It is never on a published page, and agents never get it.`
      : sources.length > 0
        ? "Press a button to use the picture that sign-in gave us. It is copied once, kept by us, shown only to you here and beside your comments in the chat view, and never on a published page. Agents never get it."
        : "Sign in again with GitHub or Google to be offered its picture. Until then your initials show.";
  return `<h2>Your profile</h2>
<div class="profile-picture">${avatar(session, session.displayName ?? session.name)}
<div class="actions">${buttons}</div></div>
<p class="note">${pictureNote}</p>
<form method="post" action="/account/profile/name" class="make">
<input type="hidden" name="csrf" value="${esc(session.csrf)}">
${error !== null ? `${alert("error", esc(error))}\n` : ""}<label>Display name <input type="text" name="name" value="${esc(shown)}" autocomplete="nickname"></label>
<button type="submit">Save</button>
</form>
<p class="note">${note}</p>`;
}

export async function account(request: Request, session: Session, token: string, env: Env, refused: { error: string; submitted: string } | null = null): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const done = query.get("done");
  const result = done !== null ? resultWords(done, labelOf(query.get("p")), query.get("p")) : null;
  const listed = await listMyWays({ token }, personContext(env));
  const mine = listed.ok ? listed.value : { ways: [], matching: true, matchingLocked: false };
  const free = await addable(env, mine.ways.map((w) => w.provider));
  const adds = free.map((p) => actionForm(session, `/account/add/${p.id}`, `Add ${p.label}`, "outline", {}, "plus")).join("\n");
  const notices = await wayNotices(token, session, env);
  const profile = (await profilesOn(env, { label: `user:${session.accountId}` })) ? `${profileCard(session, refused?.submitted ?? session.displayName ?? session.name, refused?.error ?? null, mine.ways)}\n` : "";
  return html(
    "Account",
    `${top(session, "account")}
<h1>Account</h1>
<p>The ways you sign in. Each one opens this same account, with the same pages, keys and agents.</p>
${result ? `${alert(result.error ? "error" : "ok", esc(result.text))}\n` : ""}${notices}
${profile}<h2>Ways to sign in</h2>
<div class="list">\n${mine.ways.map((w) => wayRow(w, session)).join("\n")}\n</div>
<h2>Add a way</h2>
${free.length === 0 ? `<p class="note">There is no other way to add right now.</p>` : `<p>You will be sent to the provider to sign in, then brought back here.</p>\n<div class="actions">\n${adds}\n</div>`}
<h2>Sign-ins that have your verified address</h2>
<p>Add new sign-ins that have my verified address: <strong>${mine.matching ? "On" : "Off"}</strong>. When it is on, a new sign-in whose verified address is the same as one of yours, and whose provider runs that mailbox, is asked "Is this your account?" and is added to this account only if the person says yes. Your other ways are told when one is added.${
      mine.matchingLocked ? " A way that was added like this was removed, so this stays off and cannot be turned on again." : " Removing a way that was added like this turns it off for good."
    }</p>
${mine.matchingLocked ? "" : `<div class="actions">${actionForm(session, "/account/matching", mine.matching ? "Turn off" : "Turn on", "outline sm", { on: mine.matching ? "0" : "1" })}</div>`}`,
    refused === null ? 200 : 400,
    [],
    SAME_ORIGIN_POSTS,
    "medium",
  );
}

/**
 * Saves the display name (R-0017 §2.4). The same checks as the page's other forms: the session cookie, the form token, the exact
 * Origin. While profiles are off for this person the route answers as one that does not exist. A name that breaks a rule shows the
 * Account page again with the core's words and what was typed, and nothing is saved.
 */
export async function profileNameRequest(request: Request, env: Env): Promise<Response> {
  const token = cookieOf(request, SESSION);
  if (token === null) return refusedPage();
  const session = await sessionOf(request, env);
  if (session === null) return refusedPage();
  if (!(await profilesOn(env, { label: `user:${session.accountId}` }))) return notFound();
  const form = await formOf(request, env);
  if (form === null) return refusedPage();
  const submitted = form.get("name") ?? "";
  const set = await setDisplayName({ token, csrf: form.get("csrf"), name: submitted }, personContext(env));
  if (!set.ok) {
    if (set.error.code !== "invalid_request") return refusedPage();
    return account(request, session, token, env, { error: `Nothing was saved: ${set.error.message}`, submitted });
  }
  return redirect(`/account?done=${set.value.name === null ? "name-cleared" : "name-saved"}`);
}

const sentence = (words: string) => {
  const text = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
};

/**
 * "Use the picture from <provider>" (R-0017 §2.4, T-0102): the same checks as the name form (the session cookie, the form token, the
 * exact Origin), and unknown while profiles are off for this person. The fetch, its host list and its limits are the core's. A picture
 * that is refused shows the Account page again with the core's words, and nothing is stored.
 */
export async function profilePictureFromRequest(request: Request, env: Env, providerId: string): Promise<Response> {
  const token = cookieOf(request, SESSION);
  if (token === null) return refusedPage();
  const session = await sessionOf(request, env);
  if (session === null) return refusedPage();
  if (!(await profilesOn(env, { label: `user:${session.accountId}` }))) return notFound();
  const form = await formOf(request, env);
  if (form === null) return refusedPage();
  const saved = await setPictureFromProvider({ token, csrf: form.get("csrf"), provider: providerId }, personContext(env));
  if (!saved.ok) {
    if (saved.error.code === "unauthorized") return refusedPage();
    return account(request, session, token, env, { error: sentence(saved.error.message), submitted: session.displayName ?? session.name });
  }
  return redirect("/account?done=picture-saved");
}

/** "Remove picture": forgets it and deletes its stored file. Same checks as above. */
export async function profilePictureRemoveRequest(request: Request, env: Env): Promise<Response> {
  const token = cookieOf(request, SESSION);
  if (token === null) return refusedPage();
  const session = await sessionOf(request, env);
  if (session === null) return refusedPage();
  if (!(await profilesOn(env, { label: `user:${session.accountId}` }))) return notFound();
  const form = await formOf(request, env);
  if (form === null) return refusedPage();
  const removed = await removePicture({ token, csrf: form.get("csrf") }, personContext(env));
  if (!removed.ok) return refusedPage();
  return redirect("/account?done=picture-removed");
}

/**
 * The signed-in person's own picture, for the Account page's `<img>`. Only the owner's session gets it: another session, no session,
 * a wrong id and profiles off all get the answer of a route that does not exist. The type is the stored one (read from the bytes
 * when it was stored), `nosniff` is on, and no shared cache keeps it.
 */
export async function pictureRequest(request: Request, env: Env, pictureId: string): Promise<Response> {
  const token = cookieOf(request, SESSION);
  const session = token === null ? null : await sessionOf(request, env);
  if (token === null || session === null || session.picture === null || !(await profilesOn(env, { label: `user:${session.accountId}` }))) return notFound();
  const found = await readPicture({ token, pictureId }, personContext(env));
  if (!found.ok) return notFound();
  return picture(found.value.bytes, found.value.contentType);
}

/** Step 2 of R-0012 §4: the form post that sets the state cookie and the binding cookie and sends the person to the provider. */
export async function startAdd(request: Request, env: Env, provider: SignInProvider): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const state = randomHex();
  const bound = await startAddWay({ token, csrf: form.get("csrf"), provider: provider.id, state }, personContext(env));
  if (!bound.ok) return refusedPage();
  if (!provider.ready(env)) return redirect("/account?done=add-failed");
  // Not a redirect: the app's policy has `form-action 'self'`, which a browser may apply to the redirect after a form is
  // posted (as on the Allow page). A page of ours answers and refreshes to the provider's address.
  const to = esc(provider.authorizeUrl(env, { state, nonce: await nonceOf(state) }).toString());
  return html(
    "One moment",
    `<h1>One moment</h1>\n<p><a class="button" href="${to}">Continue to ${esc(provider.label)}</a></p>`,
    200,
    [stateCookie(state), linkCookie(bound.value.binding)],
    `<meta http-equiv="refresh" content="0;url=${to}">`,
  );
}

/**
 * Steps 3 to 5: the provider's callback, when the browser carries the binding cookie. The session cookie is `Strict` and
 * does not come with the first request (a navigation begun on the provider's site), so that one answers the one-hop page,
 * which does not clear the state, the binding or the code; the second request, begun by our own page, carries it.
 */
export async function finishAddWay(request: Request, env: Env, provider: SignInProvider): Promise<Response> {
  const url = new URL(request.url);
  const session = await sessionOf(request, env);
  const site = request.headers.get("sec-fetch-site");
  if (session === null && !url.searchParams.has(HOP) && site !== "same-origin" && site !== "none") return hopPage(url);
  // From here every answer ends the attempt: both cookies are spent, and the code leaves the address.
  const to = (where: string, extra: string[] = []) => redirect(where, [noState(), noLink(), ...extra]);
  if (session === null) return to("/?signin=failed");
  const token = cookieOf(request, SESSION)!;
  const sent = cookieOf(request, STATE);
  const bound = cookieOf(request, LINK);
  const given = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const failed = () => to("/account?done=add-failed");
  if (sent === null || bound === null || given === null || sent.length !== 64 || !same(sent, given)) return failed();
  // The binding is asked before the provider's code is spent.
  const context = personContext(env);
  const checked = await checkAddWay({ token, provider: provider.id, state: sent, binding: bound }, context);
  if (!checked.ok) return failed();
  if (url.searchParams.get("error") !== null || !provider.isCode(code)) return failed();
  const person = await provider.person(env, { code, nonce: await nonceOf(sent) });
  if (person === "unreachable") return to(`/account?done=add-unreachable&p=${provider.id}`);
  if (person === "refused") return failed();
  const added = await addWay(
    { token, state: sent, binding: bound, provider: provider.id, ...person },
    { ...context, emailMatchKey: env.EMAIL_MATCH_KEY, grants: env.OAUTH_KV ? agentGrants(env) : { listGrants: async () => [], revokeGrant: async () => {} } },
  );
  if (!added.ok) return added.error.code === "unavailable" ? to("/account?done=add-unavailable") : failed();
  const value = added.value;
  // The way is on the account (or was): its picture address is kept for a later "Use the picture" (R-0017, T-0102).
  if (value.outcome !== "refused") await keepPicture(env, provider.id, { subject: person.subject, ...(person.picture === undefined ? {} : { picture: person.picture }) });
  const p = `&p=${provider.id}`;
  if (value.outcome === "refused") return to(`/account?done=${value.reason === "other_account" ? "refused" : "has"}${p}`);
  // The person's own account was the empty one: it is absorbed and its sessions ended; they continue in the other.
  return to(`/account?done=${value.outcome}${p}`, value.outcome === "absorbed" && value.session ? [sessionCookie(value.session.token)] : []);
}

const actionFailed = (reason: string) => redirect(`/account?done=${reason}`);

export async function removeRequest(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const provider = form.get("provider");
  const removed = await removeWay({ token, csrf: form.get("csrf"), provider }, personContext(env));
  if (!removed.ok) return removed.error.code === "unauthorized" ? refusedPage() : actionFailed("none");
  // The session came in by the way it removed, so it ended: say so on the page it lands on.
  if (removed.value.signedOut) return redirect("/?signin=way-removed", [noSession()]);
  return redirect(`/account?done=${removed.value.outcome}${labelOf(provider) !== null ? `&p=${provider}` : ""}`);
}

export async function matchingRequest(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const set = await setMatching({ token, csrf: form.get("csrf"), on: form.get("on") }, personContext(env));
  if (!set.ok) return set.error.code === "unauthorized" ? refusedPage() : actionFailed("none");
  return redirect(`/account?done=${set.value.held ? "matching-held" : set.value.locked ? "matching-locked" : set.value.matching ? "matching-on" : "matching-off"}`);
}

export async function dismissRequest(request: Request, env: Env): Promise<Response> {
  const form = await formOf(request, env);
  const token = cookieOf(request, SESSION);
  if (form === null || token === null) return refusedPage();
  const dismissed = await dismissWayNotice({ token, csrf: form.get("csrf"), provider: form.get("provider") }, personContext(env));
  if (!dismissed.ok) return dismissed.error.code === "unauthorized" ? refusedPage() : actionFailed("none");
  return redirect("/account?done=dismissed");
}
