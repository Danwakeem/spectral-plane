// The comment library is plain JavaScript (R-0019 §7.1); its pieces are described where they are used. The members the app and the
// Worker call are typed here; the others are reachable through the index signature, untyped.
export interface PagePath {
  from: string | null;
  steps: string[];
}
export interface BubbleItem {
  n: number;
  from: string | null;
  steps: string[];
  fx: number;
  fy: number;
  resolved: boolean;
  changed: boolean;
}
/** What a thread needs for the library to place it and draw it: the shape of `/_api/pages/<id>/comments`, less what it does not read. */
export interface PlaceableThread {
  number: number;
  anchor: Record<string, unknown> | null;
  resolved: boolean;
}
export interface PageCommentsLib {
  /** The finder of one stored page (a parsed copy, never the live one). */
  finderOf(doc: Document): unknown;
  placeThreads(finder: unknown, threads: readonly PlaceableThread[]): { places: Map<number, Element | null>; changed: Set<number> };
  bubbleItems(
    doc: Document,
    threads: readonly PlaceableThread[],
    places: ReadonlyMap<number, Element | null>,
    changed: ReadonlySet<number>,
    showResolved: boolean,
  ): { items: BubbleItem[]; drawn: Set<number> };
  /** "Bubble N was pressed": the number if it was drawn, else null. */
  acceptPress(n: unknown, drawn: ReadonlySet<number>): number | null;
  pathOf(doc: Document, el: Element): PagePath | null;
  /** What a person sees and what is stored for a picked part (`el` null: the whole page, no anchor). The anchor is the object the server takes as `anchor`. */
  describe(doc: Document, finder: unknown, el: Element | null, at: { fx: number; fy: number } | null): { text: string; anchor: Record<string, unknown> | null };
  /** A pick from the frame, believed only as far as the stored page agrees: the part (null for the whole page) and where in it. */
  acceptPick(raw: unknown, doc: Document | null): { el: Element | null; at: { fx: number; fy: number } } | null;
  /** The frame's answer to "speckPlace": the numbers found, found by place only, and drawn; null unless it answers request `seq` and names only `asked` threads. */
  acceptPlaced(raw: unknown, seq: number, asked: ReadonlySet<number>): { placed: Set<number>; changed: Set<number>; drawn: Set<number> } | null;
  /** The frame's answer to a described pick: the part and the parts above it, each as it would be recorded; null if malformed. */
  acceptPicked(raw: unknown): { text: string; anchor: Record<string, unknown> | null }[] | null;
  /** The one message that asks an agent to act on one comment (it quotes the title, the part and the note between « and »). */
  askText(title: string, artifactId: string, number: number, threadId: string, leftOn: number, current: number, part: string, note: string): string;
  /** The frame document's part before the page: the base, the policy as a <meta>, the referrer, the frame script, and the looks the page links. */
  compose(html: string, policy: string, doc: { getElementsByTagName(name: string): Iterable<Element> }, base: string, looks: Record<string, string>, extra?: string): string;
  /** The frame's script, built on first use (never by the app's shell). */
  frameScriptText(): string;
  [other: string]: any;
}
export function pageCommentsLib(): PageCommentsLib;
