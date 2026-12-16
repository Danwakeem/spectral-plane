// The templates (T-0152, R-0022 §1): first-party pages in the repository, shipped inside the Worker. The list is curated: only the founder adds a template,
// with the founder's go-ahead for that template quoted in its task contract (R-0022 §0 decision 7). A copy is an ordinary page; it never changes when a template does.
import { BOARD_TEMPLATE } from "./board";

export interface Template {
  /** Stable, lower case; the address of the template in a request. */
  id: string;
  /** Raised when the template's page or starting state changes. Copies already made never change. */
  version: number;
  title: string;
  description: string;
  /** The page keeps its data in state, so a copy must be public until the app can give a private page its state (R-0022 §3). */
  needsState: boolean;
  html: string;
  /** The page's starting slots, in the order they are written; `at` is the copy's time. Each value is at most 2,048 bytes as JSON. */
  slotsAt(at: string): { key: string; value: unknown }[];
}

export const TEMPLATES: readonly Template[] = [BOARD_TEMPLATE];
