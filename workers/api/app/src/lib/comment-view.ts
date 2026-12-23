// The commenting view's store (R-0019 §7.2, T-0119): everything the view keeps outside React, read with useSyncExternalStore. One store per
// open page and version. It holds the stored page's text (compared, never parsed, never run, never put into this document: S8), the threads,
// where each one is on the page, and the view's switches. It keeps nothing that is more sensitive than the app already holds in memory
// (S5): the page's own html and its comments, never the session cookie, the form token or a key.
//
// Placing (T-0174): the shell does not parse the page. The frame holds the real document, so it finds the part each comment is pinned to,
// draws the bubbles, and describes a picked part; the shell sends it the anchors of this page's own comments (never a note) and believes
// only small, checked answers: numbers it asked about, and for a pick a text and an anchor that the core checks again when saved.
//
// No effect and no timer (FDN-027): the loader fills it, a ref callback attaches the frame and returns the cleanup, and the frame's own
// `load` event and the person's clicks do the rest.
//
// Writing (T-0121, R-0019 §4.3, §6.2): a pick from the frame is believed only while the person is picking, and only as far as the stored
// page agrees; nothing the frame says saves, replies or resolves. Those are the person's own clicks, sent by the route's router action.
// While a note is being written (a new comment or a reply) the live frame is not in the document at all: a page can take keyboard focus
// whenever it likes (`window.focus()` works even in a frame that is hidden, inert or behind a dialog; tried in Chromium), so the only
// way to keep every keystroke in the app is for the page not to be there. In its place is a still copy with no script (T-0185), put where
// the live frame was scrolled from the two numbers the frame last reported. The view draws the frame again when writing ends.
import { pageCommentsLib, type PageCommentsLib } from "../../../src/page-comments-lib.js";
import type { PreviewData, ThreadData } from "@/lib/api";
import { acceptStateAsk, answerStateAsk, showsSavedData, type StateReply } from "@/lib/state-bridge";
import { stateAskCounter } from "@/lib/state-limit";

// The library is called once. It is used for what does not need a page: the words of a request and the checks of what the frame says.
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
  /** Whether the comments are open ("comments") or put away ("page"): a panel beside the page, a sheet over it on a phone. Closed on every visit. */
  tab: "page" | "comments";
  /** The thread shown in a popover beside its bubble (a wide screen), and where: the bubble's box inside the frame's box, or null for the top middle of the page. */
  popover: { number: number; at: Rect | null } | null;
  /** The page has been seen to have saved data: its own read of it, through this view, held a slot, or a change of it was saved (T-0252). */
  hasData: boolean;
}

/** A box in the frame's own pixels: where a bubble is, clamped to the frame's box. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The phone layout: under 768 px. */
export const NARROW = "(max-width: 767px)";

/** The largest box taken for a bubble, in pixels (a real bubble is 22 by 22): a forged box as big as the frame cannot squash the popover or push it off the window. */
export const MAX_BUBBLE = 64;

/**
 * A bubble's box as the frame said it: four finite numbers, w and h not negative. Whatever the page's script sends, the box handed on lies inside
 * the frame's own box (`width` by `height`) and is at most MAX_BUBBLE wide and high, so a lie can only misplace the popover within the page area.
 * Anything else: null.
 */
export function acceptRect(raw: unknown, width: number, height: number): Rect | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { x, y, w, h } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || typeof w !== "number" || typeof h !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w < 0 || h < 0) return null;
  const box = { w: Math.max(0, width), h: Math.max(0, height) };
  const left = Math.min(box.w, Math.max(0, x));
  const top = Math.min(box.h, Math.max(0, y));
  return { x: left, y: top, w: Math.min(w, MAX_BUBBLE, box.w - left), h: Math.min(h, MAX_BUBBLE, box.h - top) };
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
  /** The page of this version, or null: nothing to draw. Only its text is kept, to tell whether it changed. */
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
  /** Put the popover away (and a reply written in it). */
  closePopover: () => void;
  /** Put the keyboard focus on the page's frame (where a bubble is pressed): false when there is none in the document. */
  focusFrame: (bubble?: number) => boolean;
  /** True once for a thread that was chosen: its box scrolls into view (when it is drawn). */
  takeScroll: (number: number) => boolean;
  /** Where the live frame was last scrolled and how tall its document is, as checked numbers; null until it has said. Used only to place the still copy. */
  pageScroll: () => PageScroll | null;
}

/** The two numbers a frame reports about its scroll: the offset and the document height, in pixels. */
export interface PageScroll {
  y: number;
  h: number;
}
/** The tallest document the still copy is drawn at. A frame is someone else's page: it can say anything, and a lie only misplaces its own still copy. */
export const MAX_PAGE_HEIGHT = 100_000;

/** A frame's report as numbers, or null: finite and not negative, the height cut to the maximum, the offset to the height. */
export function acceptScroll(raw: unknown): PageScroll | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { y, h } = raw as { y?: unknown; h?: unknown };
  if (typeof y !== "number" || typeof h !== "number" || !Number.isFinite(y) || !Number.isFinite(h) || y < 0 || h < 0) return null;
  const height = Math.min(h, MAX_PAGE_HEIGHT);
  return { y: Math.min(y, height), h: height };
}

/** The scroll offset a frame said it had when it placed a bubble: a finite number not below 0, else null. */
function acceptOffset(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;
}

export function createCommentStore(artifactId: string): CommentStore {
  // The store's own object, so a message handler can call its methods.
  let store!: CommentStore;
  // How many asks for saved data this page view has answered lately (T-0206): one per store, so it starts again with another page or a new view.
  const askCounter = stateAskCounter();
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
    popover: null,
    hasData: false,
  };
  const listeners = new Set<() => void>();
  let html: string | null = null;
  // The request the frame was last sent to place: its number, and the threads it named (an answer is believed only for these).
  let seq = 0;
  let asked: ReadonlySet<number> = new Set();
  // The bubbles the frame drew: the only ones a press is believed for.
  let drawn: ReadonlySet<number> = new Set();
  let frame: HTMLIFrameElement | null = null;
  let ready = false;
  let title = "";
  // The part picked, as the frame described it and the parts above it; `level` past the last is the whole page.
  let picked: { chain: { text: string; anchor: Record<string, unknown> | null }[]; level: number } | null = null;
  // What a save was sent with (the words of the copied request come from it) and the clipboard's claim made in the click.
  let draft: Draft | null = null;
  let wanted: { resolve: (text: string) => void; reject: () => void; wrote: Promise<boolean> } | null = null;
  // A thread to show once the frame has it: the one just written.
  let goTo: number | null = null;
  let scroll: number | null = null;
  // A bubble whose place was asked of the frame: its answer opens the popover, and no other answer does.
  let wantAt: number | null = null;
  // The live frame's last report of its scroll offset and document height (T-0185): read when the still copy is drawn.
  let pageScroll: PageScroll | null = null;
  // Where the page was scrolled when the popover was placed at its bubble: a later report of another offset means the bubble has moved.
  let anchorScroll: number | null = null;
  // A modal dialog of the app is open (Sharing, a confirmation): its focus is not given up to a message from a page.
  const modalOpen = () => document.querySelector('[role="dialog"]:not([data-popover])[data-state="open"], [role="alertdialog"][data-state="open"]') !== null;

  const emit = (patch: Partial<ViewState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  // What the frame is sent to place and draw: the anchors of this page's threads, the numbers, a flag each and the view's switches, never a
  // note or a thread id. It answers with numbers (see `onMessage`). Nothing is said until there is a frame that has loaded.
  const sendPlace = () => {
    if (!ready || frame === null || html === null) return;
    const threads = state.threads.filter((thread) => thread.anchor !== null).map((thread) => ({ n: thread.number, anchor: thread.anchor, resolved: thread.resolved === true }));
    seq += 1;
    asked = new Set(threads.map((thread) => thread.n));
    frame.contentWindow?.postMessage({ speckPlace: { seq, show: state.showBubbles, resolved: state.showResolved, current: state.current, threads } }, "*");
  };

  const choose = (number: number, goToPart: boolean) => {
    scroll = number;
    // "Show on page" puts any popover away and leaves the comments as they are. A bubble pressed on a phone opens the comments (sheet).
    emit(goToPart ? { current: number, popover: null } : { current: number, tab: "comments" });
    sendPlace();
    if (goToPart && state.placed.has(number) && ready) frame?.contentWindow?.postMessage({ speckGoTo: number }, "*");
  };

  // The thread just written, shown as soon as there is a frame that has it.
  const settle = () => {
    if (goTo === null || !ready || frame === null || !state.placed.has(goTo)) return;
    const number = goTo;
    goTo = null;
    choose(number, true);
    // The thread just written is shown in a popover at its bubble (a wide screen); the frame says where the bubble is once it has scrolled there.
    if (!matchMedia(NARROW).matches) {
      wantAt = number;
      frame?.contentWindow?.postMessage({ speckWhere: number }, "*");
    }
  };

  // A bubble pressed: its thread opens in a popover beside it, and the comments stay as they are; on a phone, in the sheet as before.
  const press = (number: number, rect: Rect | null, at: number | null) => {
    if (matchMedia(NARROW).matches) return choose(number, false);
    if (modalOpen()) return;
    scroll = null;
    wantAt = null;
    anchorScroll = at;
    emit({ current: number, popover: { number, at: rect } });
    sendPlace();
  };

  // The page's current title, as text, for a page that shows it (the board's prompt). A page that does not listen ignores it.
  const sendTitle = () => {
    if (ready && title !== "") frame?.contentWindow?.postMessage({ speckTitle: title }, "*");
  };

  const sendPick = (on: boolean) => {
    if (ready) frame?.contentWindow?.postMessage(on ? { speckPick: "on", describe: true } : { speckPick: "off" }, "*");
  };

  // What the picked level records: the frame's own description, or, past the parts it described, the whole page.
  const recorded = (): { text: string; anchor: Record<string, unknown> | null; whole: boolean } => {
    const part = picked === null ? undefined : picked.chain[picked.level];
    return part === undefined ? { text: "The whole page", anchor: null, whole: true } : { ...part, whole: false };
  };
  const describePick = () => emit({ mode: "composing", pick: { text: recorded().text, whole: recorded().whole } });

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

  store = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => state,
    setPage(page) {
      if (page === null) {
        html = null;
        wantAt = null;
        picked = null;
        giveUpClipboard();
        emit({ version: null, popover: null, mode: "idle", pick: null, pending: false, placed: new Set(), lost: new Set(), changed: new Set() });
        return;
      }
      title = page.title;
      let stale = false;
      if (html !== page.html) {
        stale = html !== null && state.mode !== "idle";
        html = page.html;
      }
      // A part picked on the page as it was is not a part of this one: the pick is dropped, the note is kept.
      if (stale) {
        giveUpClipboard();
        // A refusal the core just gave (it says which version the page is at) is the better words.
        // The comments open on it, wherever the person is: the note is kept, so it is not typed again.
        end({ error: state.error ?? { kind: "comment", message: "The page was revised while you were writing. Nothing was saved. Pick the part again." }, tab: "comments" });
      }
      emit({ version: page.version });
      sendTitle();
      sendPlace();
    },
    setThreads(threads) {
      emit({ threads });
      sendPlace();
    },
    attach(next) {
      if (next === null) return;
      frame = next;
      ready = false;
      drawn = new Set();
      pageScroll = null;
      // Only the frame's own window is believed, and what it says is checked as data (the page in it is someone else's, and can send anything
      // its window can). An answer to a placing only for the request just made and the threads named in it. A bubble press only for a bubble
      // that was drawn, and it only chooses that thread. A pick only while the person is picking, and only if it is shaped as a described
      // pick: it shows what would be recorded, and saves nothing (the core checks the anchor when the person saves).
      const onMessage = (event: MessageEvent) => {
        if (frame === null || event.source !== frame.contentWindow) return;
        const data: unknown = event.data;
        if (typeof data !== "object" || data === null) return;
        if (Object.hasOwn(data, "speckState")) {
          // The page's own fetch of its saved data (T-0157): only a well-formed ask, and only for the page this view shows. The answer goes back to this frame alone.
          const ask = acceptStateAsk((data as { speckState: unknown }).speckState);
          if (ask === null) return;
          const sender = frame;
          void answerStateAsk(artifactId, ask, askCounter).catch((): StateReply => ({ id: ask.id, status: 500, body: null })).then((reply) => {
            if (frame === sender) sender.contentWindow?.postMessage({ speckState: reply }, "*");
            if (!state.hasData && showsSavedData(ask, reply)) emit({ hasData: true });
          });
        } else if (Object.hasOwn(data, "speckScroll")) {
          // Kept outside the state: it changes with every scroll and only the still copy reads it, when it is drawn.
          const reported = acceptScroll((data as { speckScroll: unknown }).speckScroll);
          if (reported !== null) {
            pageScroll = reported;
            // The page moved under an open popover, so it points at nothing: it goes, unless a reply with words in it is being written (then it stays, so
            // the words are not lost; the live frame is out of the document while one is written, so this is rare).
            if (state.popover !== null && state.replyText.trim() === "") {
              if (anchorScroll === null) anchorScroll = reported.y;
              else if (reported.y !== anchorScroll) store.closePopover();
            }
          }
        } else if (Object.hasOwn(data, "speckBubble")) {
          const number = lib.acceptPress((data as { speckBubble: unknown }).speckBubble, drawn);
          if (number !== null) press(number, acceptRect((data as { at?: unknown }).at, frame.clientWidth, frame.clientHeight), acceptOffset((data as { s?: unknown }).s));
        } else if (Object.hasOwn(data, "speckAt")) {
          // The answer to "where is bubble N": believed once, for the bubble asked about.
          const said = (data as { speckAt: unknown }).speckAt as { n?: unknown; at?: unknown } | null;
          if (typeof said !== "object" || said === null || wantAt === null || said.n !== wantAt || !drawn.has(wantAt)) return;
          if (modalOpen()) {
            wantAt = null;
            return;
          }
          const number = wantAt;
          wantAt = null;
          anchorScroll = acceptOffset((said as { s?: unknown }).s);
          emit({ popover: { number, at: said.at === null ? null : acceptRect(said.at, frame.clientWidth, frame.clientHeight) } });
        } else if (Object.hasOwn(data, "speckAway")) {
          // A real press on the page, outside any bubble: a popover is put away (a reply being written is kept by the route).
          if (state.popover !== null && state.replyTo === null) emit({ popover: null });
        } else if (Object.hasOwn(data, "speckPlaced")) {
          const answer = lib.acceptPlaced((data as { speckPlaced: unknown }).speckPlaced, seq, asked);
          if (answer === null) return;
          drawn = answer.drawn;
          const lost = new Set([...asked].filter((number) => !answer.placed.has(number)));
          emit({ placed: answer.placed, lost, changed: answer.changed });
          settle();
          if (wantAt !== null && drawn.has(wantAt)) frame.contentWindow?.postMessage({ speckWhere: wantAt }, "*");
        } else if (state.mode === "picking" && Object.hasOwn(data, "speckPick") && (data as { speckPick: unknown }).speckPick === "cancel") {
          end({ note: "", tell: false, error: null });
        } else if (state.mode === "picking" && Object.hasOwn(data, "speckPicked")) {
          const chain = lib.acceptPicked((data as { speckPicked: unknown }).speckPicked);
          if (chain === null) return;
          picked = { chain, level: 0 };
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
      drawn = new Set();
      // The frame is drawn again (after a note was written): the popover's thread has its bubble somewhere new.
      wantAt = state.popover !== null && state.popover.at !== null ? state.popover.number : null;
      sendTitle();
      sendPlace();
      if (state.mode === "picking") sendPick(true);
    },
    setShowBubbles(on) {
      emit({ showBubbles: on });
      sendPlace();
    },
    setShowResolved(on) {
      emit({ showResolved: on });
      sendPlace();
    },
    choose,
    reload: () => emit({ frameKey: state.frameKey + 1, popover: null }),
    closePopover() {
      if (state.popover === null) return;
      wantAt = null;
      // A reply being written in it goes with it (a sent one is on its way and is not undone).
      emit(state.replyTo !== null && !state.pending ? { popover: null, replyTo: null, replyText: "", error: null } : { popover: null });
    },
    focusFrame(bubble) {
      if (frame === null || !frame.isConnected) return false;
      frame.focus();
      // Inside the frame, focus goes to that bubble's own button (named by its number, which the app holds; the frame looks it up among its own).
      if (bubble !== undefined && drawn.has(bubble)) frame.contentWindow?.postMessage({ speckFocus: bubble }, "*");
      return true;
    },
    setTab: (tab) => emit({ tab }),
    startPick() {
      if (html === null || state.version === null || state.mode !== "idle" || state.replyTo !== null || state.pending) return;
      picked = null;
      wantAt = null;
      emit({ mode: "picking", pick: null, error: null, popover: null });
      sendPick(true);
    },
    wholePage() {
      if (html === null || state.mode === "idle") return;
      picked = { chain: [], level: 0 };
      describePick();
    },
    larger() {
      if (picked === null || state.mode !== "composing" || picked.level >= picked.chain.length) return;
      picked = { chain: picked.chain, level: picked.level + 1 };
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
      draft = { version: state.version, text: state.note, anchor: recorded().anchor };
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
      // The thread just written is shown: on a phone in the comments, which open for it; on a wide screen in a popover (see `settle`),
      // at once for a whole-page comment, which has no bubble.
      const narrow = matchMedia(NARROW).matches;
      end({ note: "", tell: false, ...(narrow ? { tab: "comments" as const } : written?.anchor === null ? { popover: { number: added.number, at: null } } : {}) });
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
      if (number !== null && state.popover?.number !== number) goTo = number;
    },
    resolvedDone: () => emit({ pending: false }),
    refused(kind, message) {
      giveUpClipboard();
      // A refusal is shown wherever the person is: the comments open on it.
      // A refusal of a reply or a resolve made in the popover is shown in the popover.
      const here = state.popover !== null && kind !== "comment" && !matchMedia(NARROW).matches;
      emit({ pending: false, error: { kind, message }, ...(here ? {} : { tab: "comments" as const }) });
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
    pageScroll: () => pageScroll,
    takeScroll(number) {
      const mine = scroll === number;
      if (mine) scroll = null;
      return mine;
    },
  };
  return store;
}
