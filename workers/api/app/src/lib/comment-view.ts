// The commenting view's store (R-0019 §7.2, T-0119): everything the view keeps outside React, read with useSyncExternalStore. One store per
// open page and version. It holds the stored page (parsed, never run, never put into this document: S8), the threads, where each one is on
// the page, what the frame was sent, and the view's switches. It keeps nothing that is more sensitive than the app already holds in memory
// (S5): the page's own html and its comments, never the session cookie, the form token or a key.
//
// No effect and no timer (FDN-027): the loader fills it, a ref callback attaches the frame and returns the cleanup, and the frame's own
// `load` event and the person's clicks do the rest.
import { pageCommentsLib, type PageCommentsLib } from "../../../src/page-comments-lib.js";
import type { PreviewData, ThreadData } from "@/lib/api";

// The library is called once. It is used for what does not turn a function into text: the finder, the places, the bubbles and the paths.
// The frame's script comes from the Worker's frame address, never from here (Vite renames the inner names the script's text needs).
const lib: PageCommentsLib = pageCommentsLib();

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
    emit({ current: number });
    sendBubbles();
    document.getElementById(`thread-${number}`)?.scrollIntoView({ block: "nearest" });
    const el = places.get(number);
    const path = goToPart && doc !== null && el ? lib.pathOf(doc, el) : null;
    if (path !== null && ready) frame?.contentWindow?.postMessage({ speckGo: { from: path.from, steps: path.steps } }, "*");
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
        emit({ version: null, ...place(state.threads) });
        return;
      }
      if (html !== page.html) {
        // A parse that runs nothing; the document is never attached to this one.
        doc = new DOMParser().parseFromString(page.html, "text/html");
        finder = lib.finderOf(doc);
        html = page.html;
      }
      emit({ version: page.version, ...place(state.threads) });
      sendBubbles();
    },
    setThreads(threads) {
      emit({ threads, ...place(threads) });
      sendBubbles();
    },
    attach(next) {
      if (next === null) return;
      frame = next;
      ready = false;
      live = false;
      // Only the frame's own window is believed, and only for a bubble that was drawn. A pick is not read here at all: nothing is written
      // from this view (B3).
      const onMessage = (event: MessageEvent) => {
        if (frame === null || event.source !== frame.contentWindow) return;
        const data: unknown = event.data;
        if (typeof data !== "object" || data === null || !Object.hasOwn(data, "speckBubble")) return;
        const number = lib.acceptPress((data as { speckBubble: unknown }).speckBubble, drawn);
        if (number !== null) choose(number, false);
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
  };
}
