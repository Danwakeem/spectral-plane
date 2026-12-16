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
  /** The frame document's part before the page: the base, the policy as a <meta>, the referrer, the frame script, and the looks the page links. */
  compose(html: string, policy: string, doc: { getElementsByTagName(name: string): Iterable<Element> }, base: string, looks: Record<string, string>): string;
  [other: string]: any;
}
export function pageCommentsLib(): PageCommentsLib;
