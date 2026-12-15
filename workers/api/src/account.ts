// The flows behind "Add a way" and the picture route (R-0012 §4, A2, A6; T-0091). The Account screen itself is the React app's
// (app-react.ts, T-0113); what stays here are the two server-rendered steps that leave and come back to this host, and the
// picture of the signed-in person. A fourth adapter beside app.ts's others: it parses a form, calls a capability of the core, and
// redirects to the screen with a fixed key (`?done=`) that the screen turns into words (AP-009). Every rule is in
// packages/core/src/capabilities.ts; nothing here decides who gets into an account.
//
// No script, no inline style. Nothing here is logged: not the code, the state, the binding, the session or the token.
import { addWay, checkAddWay, readPicture, same, startAddWay } from "@spectral/core";
import {
  HOP,
  SESSION,
  STATE,
  cookie,
  cookieOf,
  esc,
  formOf,
  hopPage,
  html,
  nonceOf,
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
} from "./app";
import type { Env } from "./env";
import { keepPicture } from "./profile";
import { agentGrants } from "./oauth";
import type { SignInProvider } from "./providers";

/** The second short cookie of an attempt to add a way: a hash of the session's secret, the state and the provider. */
export const LINK = "__Host-link-bind";
const LINK_SECONDS = 600;
// Lax, like the state cookie: the provider's redirect back is a cross-site navigation and must carry it. The session
// cookie is Strict and does not come with that first request (see `finishAddWay`).
export const linkCookie = (binding: string) => cookie(LINK, binding, LINK_SECONDS, "Lax");
export const noLink = () => cookie(LINK, "", 0, "Lax");

/**
 * The signed-in person's own picture, for the Account page's `<img>`. Only the owner's session gets it: another session, no session,
 * and a wrong id all get the answer of a route that does not exist. The type is the stored one (read from the bytes
 * when it was stored), `nosniff` is on, and no shared cache keeps it.
 */
export async function pictureRequest(request: Request, env: Env, pictureId: string): Promise<Response> {
  const token = cookieOf(request, SESSION);
  const session = token === null ? null : await sessionOf(request, env);
  if (token === null || session === null || session.picture === null) return notFound();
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
