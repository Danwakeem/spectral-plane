// The page templates (T-0240, R-0028 §5): data in, checked, page out. Browse copies each with its example (../templates/pages.ts); the in-app agent will fill them in.
import { CALENDAR } from "./calendar";
import { COMPARISON } from "./comparison";
import { applyDataEdit } from "./edit";
import { EXPLAINER } from "./explainer";
import { LIST } from "./list";
import { PLAN } from "./plan";
import { QUIZ } from "./quiz";
import { RSVP } from "./rsvp";
import { checkSchema } from "./schema";
import { SUMMARY } from "./summary";
import type { PageTemplate } from "./template";
import { TRIP } from "./trip";

export type { DataEdit } from "./edit";
export type { PageTemplate } from "./template";
export type { ObjectSchema, Schema } from "./schema";

export const PAGE_TEMPLATES: readonly PageTemplate[] = [RSVP, TRIP, CALENDAR, QUIZ, EXPLAINER, PLAN, SUMMARY, COMPARISON, LIST];

export type TemplateData = { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] };
export type RenderedTemplate =
  | { ok: true; data: Record<string, unknown>; title: string; html: string; slots: { key: string; value: unknown }[] }
  | { ok: false; errors: string[] };

const find = (templateId: unknown) => PAGE_TEMPLATES.find((t) => t.id === templateId);
const unknown = () => ({ ok: false as const, errors: [`no such template; the templates are ${PAGE_TEMPLATES.map((t) => t.id).join(", ")}`] });

/** The data as the template will use it, or plain words saying what to change. */
export function checkPageTemplateData(templateId: unknown, input: unknown): TemplateData {
  const template = find(templateId);
  if (!template) return unknown();
  const checked = checkSchema(template.schema, input);
  if (!checked.ok) return checked;
  const data = checked.data as Record<string, unknown>;
  const errors = template.check?.(data) ?? [];
  return errors.length ? { ok: false, errors: errors.slice(0, 8) } : { ok: true, data };
}

/** The only way to a page: the data is checked first. `title` and `html` are what publishArtifact takes; `slots` are the page's starting saved data. */
export function renderPageTemplate(templateId: unknown, input: unknown): RenderedTemplate {
  const checked = checkPageTemplateData(templateId, input);
  if (!checked.ok) return checked;
  const template = find(templateId)!;
  return { ok: true, data: checked.data, title: checked.data.title as string, html: template.render(checked.data), slots: template.slots?.(checked.data) ?? [] };
}

/**
 * One small change to a page's data, checked like the first data. Ask `renderPageTemplate` for the page again with the data it returns.
 * The data given is checked first, so an edit is only ever made to data the template accepts.
 */
export function editPageTemplateData(templateId: unknown, data: unknown, edit: unknown): TemplateData {
  const current = checkPageTemplateData(templateId, data);
  if (!current.ok) return current;
  const changed = applyDataEdit(current.data, edit);
  return changed.ok ? checkPageTemplateData(templateId, changed.data) : changed;
}
