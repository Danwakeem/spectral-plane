// The only module that calls /_api/ (R-0018 §3.1). Same origin, the session cookie, JSON. A 401 means the person is signed out:
// the browser goes to the home page (a real navigation, as the server-rendered pages redirect today) and the router waits for it.
export interface SessionData {
  name: string;
  /** An address on this origin, or null: then the initial shows. */
  picture: string | null;
  /** The form token, for every change. */
  csrf: string;
}
export type PageState = "published" | "archived" | "removed";
export interface PageData {
  id: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  state: PageState;
  /** The public link, only while the page is published and its link was kept. */
  openUrl: string | null;
  /** The number a restore must carry, only for a page its owner archived. */
  putBackId: number | null;
  openComments: number;
}
interface PagesAnswer {
  pages: PageData[];
  next: string | null;
}

const signedOut = (): Promise<never> => {
  window.location.assign("/");
  return new Promise<never>(() => {});
};

async function answerOf<T>(response: Response): Promise<T> {
  if (response.status === 401) return await signedOut();
  if (!response.ok) throw new Response("The list could not be loaded.", { status: response.status });
  return (await response.json()) as T;
}

const get = <T>(path: string) => fetch(path, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }).then((r) => answerOf<T>(r));

export const getSession = () => get<SessionData>("/_api/session");

/** Every page of the person, following the cursor (50 a page), so that the two tabs count right. */
export async function getPages(): Promise<PageData[]> {
  const all: PageData[] = [];
  let before: string | null = null;
  // The most pages a person can hold is far below this; the bound only stops a loop that is not ending.
  for (let round = 0; round < 40; round++) {
    const answer: PagesAnswer = await get<PagesAnswer>(`/_api/pages${before === null ? "" : `?before=${encodeURIComponent(before)}`}`);
    all.push(...answer.pages);
    if (answer.next === null) break;
    before = answer.next;
  }
  return all;
}

export type Change = { ok: true } | { ok: false; code: string };

async function post(path: string, body: Record<string, unknown>): Promise<Change> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 401) return await signedOut();
  if (response.ok) return { ok: true };
  const code = ((await response.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
  return { ok: false, code: typeof code === "string" ? code : "failed" };
}

export const archivePage = (csrf: string, artifactId: string) => post("/_api/pages/take-down", { csrf, artifactId });
export const restorePage = (csrf: string, artifactId: string, takedownId: number) => post("/_api/pages/put-back", { csrf, artifactId, takedownId });
