// The picture on a Browse card (T-0152, T-0242): a drawing of the template's layout in simple shapes and the app's own colour tokens, so it follows every theme.
// Nothing loads and no word of a template is in it. It is decoration only.
import type { ReactNode } from "react";
import { LayoutTemplateIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A heading, and a line of text. */
const Title = ({ className }: { className?: string }) => <span className={cn("h-2 w-2/5 shrink-0 rounded-full bg-primary/50", className)} />;
const Line = ({ className }: { className?: string }) => <span className={cn("block h-1 shrink-0 rounded-full bg-muted-foreground/30", className)} />;
const BOX = "rounded-md border bg-card";

/** Five lanes of small cards. */
function Board() {
  const lanes = [2, 1, 1, 2, 3];
  return (
    <div className="flex h-full w-full items-stretch gap-1.5 p-4">
      {lanes.map((cards, lane) => (
        <div key={lane} className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-md border bg-card/60 p-1.5">
          <span className="h-1 w-3/4 rounded-full bg-primary/40" />
          {Array.from({ length: cards }, (_, card) => (
            <span key={card} className="h-5 rounded-sm border bg-card" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The page of one template: a column of its parts. */
const Sheet = ({ children }: { children: ReactNode }) => <div className="mx-auto flex h-full w-full max-w-64 flex-col gap-1.5 px-4 py-3 sm:gap-2 sm:py-4">{children}</div>;

/** An event: its details in a box, three answers to choose from and a button. */
function Rsvp() {
  return (
    <Sheet>
      <Title />
      <div className={cn(BOX, "flex flex-1 flex-col justify-center gap-1.5 px-2.5")}>
        <Line className="w-1/2" />
        <Line className="w-2/3" />
        <Line className="w-2/5" />
      </div>
      <div className="flex shrink-0 gap-3">
        {[0, 1, 2].map((n) => (
          <span key={n} className="flex flex-1 items-center gap-1">
            <span className={cn("size-2.5 shrink-0 rounded-full border border-primary/60", n === 0 ? "bg-primary/60" : "bg-card")} />
            <Line className="min-w-0 flex-1 shrink" />
          </span>
        ))}
      </div>
      <span className="h-3.5 w-16 shrink-0 rounded-sm bg-primary/60" />
    </Sheet>
  );
}

/** Days one under the other, on a line with a dot for each. */
function Trip() {
  return (
    <Sheet>
      <Title />
      <div className="relative flex flex-1 flex-col gap-1.5">
        <span className="absolute top-2 bottom-2 left-[0.3rem] w-px bg-primary/40" />
        {["w-3/5", "w-4/5", "w-1/2"].map((width) => (
          <div key={width} className="flex flex-1 items-stretch gap-2">
            <span className="relative size-2.5 shrink-0 self-center rounded-full bg-primary/70" />
            <div className={cn(BOX, "flex flex-1 items-center px-2")}>
              <Line className={width} />
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/** A month, with a few days marked. */
function Calendar() {
  const marked = [3, 10, 16, 17];
  return (
    <Sheet>
      <Title />
      <div className="grid flex-1 grid-cols-7 grid-rows-4 gap-0.5">
        {Array.from({ length: 28 }, (_, day) => (
          <span key={day} className={cn("rounded-[3px] border", marked.includes(day) ? "border-primary/60 bg-primary/50" : "bg-card")} />
        ))}
      </div>
    </Sheet>
  );
}

/** A question and three answers, one of them picked. */
function Quiz() {
  return (
    <Sheet>
      <Title className="w-3/4" />
      {["w-2/5", "w-3/5", "w-1/3"].map((width, n) => (
        <div key={width} className={cn(BOX, "flex flex-1 items-center gap-2 px-2", n === 1 && "border-primary/60 bg-primary/10")}>
          <span className={cn("size-2.5 shrink-0 rounded-full border border-primary/60", n === 1 ? "bg-primary/70" : "bg-card")} />
          <Line className={width} />
        </div>
      ))}
    </Sheet>
  );
}

/** A heading, some text and a small bar chart. */
function Explainer() {
  return (
    <Sheet>
      <Title />
      <Line className="w-full" />
      <Line className="w-5/6" />
      <Line className="w-2/3" />
      <div className={cn(BOX, "flex min-h-0 flex-1 items-end justify-around gap-2 px-3 pt-2")}>
        {["h-full", "h-3/5", "h-2/5", "h-1/4"].map((height) => (
          <span key={height} className={cn("w-5 rounded-t-sm bg-primary/50", height)} />
        ))}
      </div>
    </Sheet>
  );
}

/** How far the plan is, then its stages: done, where you are now, and later. */
function Plan() {
  return (
    <Sheet>
      <Title />
      <span className="h-1.5 w-full shrink-0 overflow-hidden rounded-full border bg-card">
        <span className="block h-full w-2/5 bg-primary/70" />
      </span>
      {[0, 1, 2].map((stage) => (
        <div key={stage} className={cn(BOX, "flex flex-1 items-center gap-2 px-2", stage === 1 && "border-primary/60 bg-primary/15")}>
          <span className={cn("size-2.5 shrink-0 rounded-full border border-primary/60", stage === 0 ? "bg-primary/70" : "bg-card")} />
          <Line className="w-2/5" />
          {stage === 1 && <span className="ml-auto h-2.5 w-9 shrink-0 rounded-full bg-primary/70" />}
        </div>
      ))}
    </Sheet>
  );
}

/** Three key numbers, then a few lines. */
function Summary() {
  return (
    <Sheet>
      <Title />
      <div className="grid flex-1 grid-cols-3 gap-1.5">
        {[0, 1, 2].map((n) => (
          <div key={n} className={cn(BOX, "flex flex-col justify-center gap-1.5 px-2")}>
            <Line className="w-2/3" />
            <span className="h-3 w-full rounded-sm bg-primary/60" />
          </div>
        ))}
      </div>
      <Line className="w-full" />
      <Line className="w-4/5" />
      <Line className="w-3/5" />
    </Sheet>
  );
}

/** A table of three options, one of them picked: each criterion's name is a band across the table, above its row of values. */
function Comparison() {
  const row = (head: boolean) => (
    <div className="grid flex-1 grid-cols-3">
      {[0, 1, 2].map((column) => (
        <span key={column} className={cn("flex items-center px-1.5", column === 1 && "border-x border-primary/60 bg-primary/20")}>
          <Line className={head ? "h-1.5 w-full bg-primary/50" : "w-2/3"} />
        </span>
      ))}
    </div>
  );
  return (
    <Sheet>
      <Title />
      <div className={cn(BOX, "flex min-h-0 flex-1 flex-col overflow-hidden")}>
        {row(true)}
        {["w-1/4", "w-1/3", "w-1/5"].map((width) => (
          <div key={width} className="flex flex-[2] flex-col border-t">
            <span className="flex flex-1 items-center bg-muted px-1.5">
              <Line className={cn("bg-muted-foreground/60", width)} />
            </span>
            {row(false)}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/** How much is done, then rows ticked and not. */
function List() {
  return (
    <Sheet>
      <Title />
      <span className="h-1.5 w-full shrink-0 overflow-hidden rounded-full border bg-card">
        <span className="block h-full w-1/2 bg-primary/70" />
      </span>
      {["w-2/5", "w-3/5", "w-1/2", "w-1/3"].map((width, n) => (
        <div key={width} className="flex flex-1 items-center gap-2 border-b">
          <span className={cn("size-2.5 shrink-0 rounded-[3px] border border-primary/60", n < 2 ? "bg-primary/70" : "bg-card")} />
          <Line className={cn(width, n < 2 && "h-px")} />
        </div>
      ))}
    </Sheet>
  );
}

const PREVIEWS: Record<string, () => ReactNode> = { board: Board, rsvp: Rsvp, trip: Trip, calendar: Calendar, quiz: Quiz, explainer: Explainer, plan: Plan, summary: Summary, comparison: Comparison, list: List };

/** The picture for a template; one with no drawing of its own has an icon. */
export function TemplatePreview({ id }: { id: string }) {
  const Drawing = Object.hasOwn(PREVIEWS, id) ? PREVIEWS[id] : undefined;
  return (
    <div className="h-full w-full overflow-hidden" aria-hidden="true" data-preview={Drawing ? id : "icon"}>
      {Drawing ? (
        <Drawing />
      ) : (
        <div className="grid h-full place-items-center">
          <LayoutTemplateIcon className="size-10 text-primary/60" strokeWidth={1.5} />
        </div>
      )}
    </div>
  );
}
