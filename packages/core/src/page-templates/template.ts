// The shape of a page template (T-0240, R-0028 §5): a model fills in data as JSON, our code checks it and writes the page. Kept apart from ../templates/,
// which are whole pages a person copies (../templates/pages.ts makes one of each example).
import type { ObjectSchema } from "./schema";

export interface PageTemplate<D = any> {
  /** Stable, lower case. */
  id: string;
  title: string;
  /** One sentence, for a model choosing among the templates. */
  useWhen: string;
  /** What a person might type to the in-app assistant to get this template (T-0264): its start screen offers it to tap. */
  suggestion: string;
  /** What `data` must be. */
  schema: ObjectSchema;
  /** A filled-in `data` that passes. */
  example: D;
  /** Rules the schema can't say, over data that already passed it. Each error is plain words naming the field. */
  check?(data: D): string[];
  /** The page. Call only with checked data (renderPageTemplate does). */
  render(data: D): string;
  /** Saved data the page needs before a visitor can use it: a visitor may change a slot, never create one (/s/). */
  slots?(data: D): { key: string; value: unknown }[];
}
