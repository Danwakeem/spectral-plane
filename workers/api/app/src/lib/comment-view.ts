// The commenting view's store (R-0019 §7.2, T-0119): everything the view keeps outside React, read with useSyncExternalStore. One store per
// open page and version. It holds the stored page (parsed, never run, never put into this document: S8), the threads, where each one is on
// the page, what the frame was sent, and the view's switches. It keeps nothing that is more sensitive than the app already holds in memory
// (S5): the page's own html and its comments, never the session cookie, the form token or a key.
//
// No effect and no timer (FDN-027): the loader fills it, a ref callback attaches the frame and returns the cleanup, and the frame's own
// `load` event and the person's clicks do the rest.
//
// Writing (T-0121, R-0019 §4.3, §6.2): a pick from the frame is believed only while the person is picking, and only as far as the stored
// page agrees; nothing the frame says saves, replies or resolves. Those are the person's own clicks, sent by the route's router action.
// While a note is being written (a new comment or a reply) the frame is not in the document at all: a page can take keyboard focus
// whenever it likes (`window.focus()` works even in a frame that is hidden, inert or behind a dialog; tried in Chromium), so the only
// way to keep every keystroke in the app is for the page not to be there. The view draws the frame again when writing ends.
import { pageCommentsLib, type PageCommentsLib } from "../../../src/page-comments-lib.js";
import type { PreviewData, ThreadData } from "@/lib/api";
import { acceptStateAsk, answerStateAsk, type StateReply } from "@/lib/state-bridge";

// The library is called once. It is used for what does not turn a function into text: the finder, the places, the bubbles and the paths.
// The frame's script comes from the Worker's frame address, never from here (Vite renames the inner names the script's text needs).
const lib: PageCommentsLib = pageCommentsLib();

export type Mode = "idle" | "picking" | "composing";
export type WriteKind = "comment" | "reply" | "resolve";
export interface ViewState {
  artifactId: string;
  /** The version of the page held, or null: no page (archived or removed). */
  version: number | null;
  threads: readonly ThreadData[];
  /** Thread numbers whose part was found on this version, and those pinned to a part that is no longer there. */
  placed: ReadonlySet<number>;
  lost: ReadonlySet<number>;
  /** Found only by their place: the part is where the comment was left, but its text has changed (T-0105). */
  changed: ReadonlySet<number>;
  showBubbles: boolean;
  showResolved: boolean;
  /** The thread chosen, by its bubble or by "Show on page". */
  current: number | null;
  /** Changes with every Reload: the frame is made again (the parent drives it, S6). */
  frameKey: number;
  /** Picking a part of the page, or writing a note about the part (or the whole page) that was picked. */
  mode: Mode;
  /** What was picked, as it will be recorded: the text shown to the person before Save. */
  pick: { text: string; whole: boolean } | null;
  note: string;
  /** Copy a request for the agent when the comment is saved (off by default). */
  tell: boolean;
  /** The thread a reply is being written on, and the reply. */
  replyTo: string | null;
  replyText: string;
  /** A write has been sent and not answered. */
  pending: boolean;
  /** The last refusal, in the core's words, and which write it was. */
  error: { kind: WriteKind; message: string } | null;
  /** What was last put on the clipboard (or could not be): the words in full, so the person can compare what they paste. */
  copied: { text: string; ok: boolean } | null;
  /** The phone's two tabs. */
  tab: "page" | "comments";
}

/** What a new comment is saved with. */
export interface Draft {
  version: number;
  text: string;
  anchor: Record<string, unknown> | null;
}

export interface CommentStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ViewState;
  /** The page of this version, or null: nothing to draw. Parsed again only if the version or the text changed. */
  setPage: (page: PreviewData | null) => void;
  setThreads: (threads: readonly ThreadData[]) => void;
  /** A ref callback for the frame: listens to it, and returns what stops listening. */
  attach: (frame: HTMLIFrameElement | null) => (() => void) | void;
  /** The frame's `load` event: it is blank until it is sent its bubbles. */
  frameLoaded: () => void;
  setShowBubbles: (on: boolean) => void;
  setShowResolved: (on: boolean) => void;
  /** A thread chosen; with `goToPart` the page scrolls to its part and lights it up. */
  choose: (number: number, goToPart: boolean) => void;
  reload: () => void;
  setTab: (tab: "page" | "comments") => void;
  /** "Comment": the frame's crosshair; the next pick is believed. */
  startPick: () => void;
  /** Comment on the whole page. */
  wholePage: () => void;
  /** The picked part's parent (not the page itself). */
  larger: () => void;
  /** Cancel (and Escape): back to reading, the note dropped. */
  cancel: () => void;
  setNote: (text: string) => void;
  setTell: (on: boolean) => void;
  /** Save: the note and where it goes, or null (nothing to save, or a write is on its way). With the tick box on, the clipboard is claimed here, inside the click. */
  beginSave: () => Draft | null;
  openReply: (threadId: string) => void;
  setReplyText: (text: string) => void;
  cancelReply: () => void;
  /** Send the reply: its thread and words, or null. */
  beginReply: () => { threadId: string; text: string } | null;
  /** A resolve or a reopen is on its way (false: one is already). */
  beginResolve: () => boolean;
  /** What the route answered. Called by the router actions, which run outside React. */
  saved: (added: { number: number; threadId: string }) => void;
  replied: (number: number | null) => void;
  resolvedDone: () => void;
  refused: (kind: WriteKind, message: string) => void;
  /** Copy the request that asks the agent to act on this thread, inside the click. */
  copyRequest: (thread: ThreadData) => void;
  /** True once for a thread that was chosen: its box scrolls into view (when it is drawn). */
  takeScroll: (number: number) => boolean;
}

export function createCommentStore(artifactId: string): CommentStore {
  let state: ViewState = {
    artifactId,
    version: null,
    threads: [],
    placed: new Set(),
    lost: new Set(),
    changed: new Set(),
    showBubbles: true, // E5 a: the person opened the view to comment
    showResolved: false,
    current: null,
    frameKey: 0,
    mode: "idle",
    pick: null,
    note: "",
    tell: false,
    replyTo: null,
    replyText: "",
    pending: false,
    error: null,
    copied: null,
    tab: "page",
  };
  const listeners = new Set<() => void>();
  let doc: Document | null = null;
  let finder: unknown = null;
  let html: string | null = null;
  let places: Map<number, Element | null> = new Map();
  let changed: Set<number> = new Set();
  let drawn: ReadonlySet<number> = new Set();
  let frame: HTMLIFrameElement | null = null;
  let ready = false;
  let live = false;
  let title = "";
  // The part picked: a part of the stored page (never of the live one), where in it, and what is recorded for it.
  let picked: { el: Element | null; at: { fx: number; fy: number } | null; anchor: Record<string, unknown> | null } | null = null;
  // What a save was sent with (the words of the copied request come from it) and the clipboard's claim made in the click.
  let draft: Draft | null = null;
  let wanted: { resolve: (text: string) => void; reject: () => void; wrote: Promise<boolean> } | null = null;
  // A thread to show once the frame has it: the one just written.
  let goTo: number | null = null;
  let scroll: number | null = null;

  const emit = (patch: Partial<ViewState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  // What the frame is sent to draw: paths, places in a part's box, numbers and flags, never a note. Nothing is said until there is
  // something to draw, and what was drawn is taken away once.
  const sendBubbles = () => {
    let items: unknown[] = [];
    drawn = new Set();
    if (doc !== null && state.showBubbles) {
      const made = lib.bubbleItems(doc, state.threads, places, changed, state.showResolved);
      items = made.items;
      drawn = made.drawn;
    }
    if (!ready || frame === null) return;
    if (items.length === 0 && !live) return;
    live = items.length > 0;
    frame.contentWindow?.postMessage({ speckBubbles: { current: state.current !== null && drawn.has(state.current) ? state.current : null, items } }, "*");
  };

  const place = (threads: readonly ThreadData[]) => {
    ({ places, changed } = lib.placeThreads(finder, threads));
    const placed = new Set<number>();
    const lost = new Set<number>();
    for (const [number, el] of places) (el === null ? lost : placed).add(number);
    return { placed, lost, changed: new Set(changed) };
  };

  const choose = (number: number, goToPart: boolean) => {
    scroll = number;
    emit({ current: number, tab: goToPart ? "page" : "comments" });
    sendBubbles();
    const el = places.get(number);
    const path = goToPart && doc !== null && el ? lib.pathOf(doc, el) : null;
    if (path !== null && ready) frame?.contentWindow?.postMessage({ speckGo: { from: path.from, steps: path.steps } }, "*");
  };

  // The thread just written, shown as soon as there is a frame that has it.
  const settle = () => {
    if (goTo === null || !ready || frame === null || !places.has(goTo)) return;
    const number = goTo;
    goTo = null;
    choose(number, true);
  };

  const sendPick = (on: boolean) => {
    if (ready) frame?.contentWindow?.postMessage({ speckPick: on ? "on" : "off" }, "*");
  };

  const describePick = () => {
    if (picked === null || doc === null) return;
    const where = lib.describe(doc, finder, picked.el, picked.at);
    picked.anchor = where.anchor;
    emit({ mode: "composing", pick: { text: where.text, whole: picked.el === null } });
  };

  const end = (patch: Partial<ViewState>) => {
    picked = null;
    sendPick(false);
    emit({ mode: "idle", pick: null, pending: false, ...patch });
  };

  // A bad answer, or none: the write is over, and the clipboard's claim with it.
  const giveUpClipboard = () => {
    wanted?.reject();
    wanted = null;
  };

  const askFor = (thread: ThreadData, note: string) => {
    const part = typeof thread.anchor?.snapshot === "string" ? thread.anchor.snapshot : "The whole page";
    return lib.askText(title, artifactId, thread.number, thread.threadId, thread.version, state.version ?? thread.version, part, note);
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => state,
    setPage(page) {
      if (page === null) {
        doc = null;
        finder = null;
        html = null;
        picked = null;
        giveUpClipboard();
        emit({ version: null, mode: "idle", pick: null, pending: false, ...place(state.threads) });
        return;
      }
      title = page.title;
      let stale = false;
      if (html !== page.html) {
        // A parse that runs nothing; the document is never attached to this one.
        stale = html !== null && state.mode !== "idle";
        doc = new DOMParser().parseFromString(page.html, "text/html");
        finder = lib.finderOf(doc);
        html = page.html;
      }
      // A part picked on the page as it was is not a part of this one: the pick is dropped, the note is kept.
      if (stale) {
        giveUpClipboard();
        // A refusal the core just gave (it says which version the page is at) is the better words.
        end({ error: state.error ?? { kind: "comment", message: "The page was revised while you were writing. Nothing was saved. Pick the part again." } });
      }
      emit({ version: page.version, ...place(state.threads) });
      sendBubbles();
    },
    setThreads(threads) {
      emit({ threads, ...place(threads) });
      sendBubbles();
      settle();
    },
    attach(next) {
      if (next === null) return;
      frame = next;
      ready = false;
      live = false;
      // Only the frame's own window is believed. A bubble press only for a bubble that was drawn, and it only chooses that thread. A pick only
      // while the person is picking, and only as far as the stored page agrees: it shows what would be recorded, and saves nothing.
      const onMessage = (event: MessageEvent) => {
        if (frame === null || event.source !== frame.contentWindow) return;
        const data: unknown = event.data;
        if (typeof data !== "object" || data === null) return;
        if (Object.hasOwn(data, "speckState")) {
          // The page's own fetch of its saved data (T-0157): only a well-formed ask, and only for the page this view shows. The answer goes back to this frame alone.
          const ask = acceptStateAsk((data as { speckState: unknown }).speckState);
          if (ask === null) return;
          const sender = frame;
          void answerStateAsk(artifactId, ask).catch((): StateReply => ({ id: ask.id, status: 500, body: null })).then((reply) => {
            if (frame === sender) sender.contentWindow?.postMessage({ speckState: reply }, "*");
          });
        } else if (Object.hasOwn(data, "speckBubble")) {
          const number = lib.acceptPress((data as { speckBubble: unknown }).speckBubble, drawn);
          if (number !== null) choose(number, false);
        } else if (Object.hasOwn(data, "speckPick") && state.mode === "picking") {
          if ((data as { speckPick: unknown }).speckPick === "cancel") {
            end({ note: "", tell: false, error: null });
            return;
          }
          const pick = lib.acceptPick((data as { speckPick: unknown }).speckPick, doc);
          if (pick === null) return;
          picked = { el: pick.el, at: pick.at, anchor: null };
          describePick();
        }
      };
      window.addEventListener("message", onMessage);
      return () => {
        window.removeEventListener("message", onMessage);
        if (frame === next) {
          frame = null;
          ready = false;
        }
      };
    },
    frameLoaded() {
      ready = true;
      live = false;
      sendBubbles();
      if (state.mode === "picking") sendPick(true);
      settle();
    },
    setShowBubbles(on) {
      emit({ showBubbles: on });
      sendBubbles();
    },
    setShowResolved(on) {
      emit({ showResolved: on });
      sendBubbles();
    },
    choose,
    reload: () => emit({ frameKey: state.frameKey + 1 }),
    setTab: (tab) => emit({ tab }),
    startPick() {
      if (doc === null || state.version === null || state.mode !== "idle" || state.replyTo !== null || state.pending) return;
      picked = null;
      emit({ mode: "picking", pick: null, error: null, tab: "page" });
      sendPick(true);
    },
    wholePage() {
      if (doc === null || state.mode === "idle") return;
      picked = { el: null, at: null, anchor: null };
      describePick();
    },
    larger() {
      if (picked?.el == null || doc === null || state.mode !== "composing") return;
      const up = picked.el.parentElement;
      picked = { el: up === null || up === doc.body || up === doc.documentElement ? null : up, at: null, anchor: null };
      describePick();
    },
    cancel() {
      if (state.mode === "idle" || state.pending) return;
      end({ note: "", tell: false, error: null });
    },
    setNote: (note) => emit({ note }),
    setTell: (tell) => emit({ tell }),
    beginSave() {
      if (state.mode !== "composing" || picked === null || state.version === null || state.pending || state.note.trim() === "") return null;
      draft = { version: state.version, text: state.note, anchor: picked.anchor };
      // The clipboard is claimed here, inside the click, with the words still to come: they are known once the comment has a number.
      wanted = null;
      if (state.tell) {
        try {
          let resolve: (text: string) => void = () => {};
          let reject: () => void = () => {};
          const asked = new Promise<string>((ok, no) => {
            resolve = ok;
            reject = () => no(new Error("not saved"));
          });
          const wrote = navigator.clipboard.write([new ClipboardItem({ "text/plain": asked.then((text) => new Blob([text], { type: "text/plain" })) })]).then(
            () => true,
            () => false,
          );
          wanted = { resolve, reject, wrote };
        } catch {
          wanted = null;
        }
      }
      emit({ pending: true, error: null, copied: null });
      return draft;
    },
    openReply(threadId) {
      if (state.pending || state.version === null) return;
      emit({ replyTo: threadId, replyText: state.replyTo === threadId ? state.replyText : "", error: null });
    },
    setReplyText: (replyText) => emit({ replyText }),
    cancelReply() {
      if (!state.pending) emit({ replyTo: null, replyText: "", error: null });
    },
    beginReply() {
      if (state.replyTo === null || state.pending || state.replyText.trim() === "") return null;
      emit({ pending: true, error: null });
      return { threadId: state.replyTo, text: state.replyText };
    },
    beginResolve() {
      if (state.pending) return false;
      emit({ pending: true, error: null });
      return true;
    },
    saved(added) {
      const written = draft;
      draft = null;
      goTo = added.number;
      const claim = wanted;
      wanted = null;
      end({ note: "", tell: false });
      if (claim !== null && written !== null) {
        const part = typeof written.anchor?.snapshot === "string" ? written.anchor.snapshot : "The whole page";
        const text = lib.askText(title, artifactId, added.number, added.threadId, written.version, written.version, part, written.text);
        claim.resolve(text);
        void claim.wrote.then((ok) => emit({ copied: { text, ok } }));
      }
      settle();
    },
    replied(number) {
      emit({ replyTo: null, replyText: "", pending: false });
      if (number !== null) goTo = number;
    },
    resolvedDone: () => emit({ pending: false }),
    refused(kind, message) {
      giveUpClipboard();
      emit({ pending: false, error: { kind, message } });
    },
    copyRequest(thread) {
      if (state.version === null || thread.comments.length === 0) return;
      const text = askFor(thread, thread.comments[0]!.body);
      const done = (ok: boolean) => emit({ copied: { text, ok } });
      try {
        void navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
      } catch {
        done(false);
      }
    },
    takeScroll(number) {
      const mine = scroll === number;
      if (mine) scroll = null;
      return mine;
    },
  };
}
