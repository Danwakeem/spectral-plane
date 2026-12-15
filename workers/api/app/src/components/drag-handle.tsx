import type { DraggableAttributes } from "@dnd-kit/core";
import { CheckIcon, GripVerticalIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The part of a card that a keyboard (or a screen reader) picks up: a real button. Space or Enter picks the card up, the arrow keys go to a
 * place it may be dropped in, Space drops it, Escape puts it back (dnd-kit's keyboard sensor). A mouse or a finger takes the whole card.
 */
export function DragHandle({ label, attributes, setRef, className }: { label: string; attributes: DraggableAttributes; setRef: (node: HTMLElement | null) => void; className?: string }) {
  return (
    <button
      type="button"
      ref={setRef}
      {...attributes}
      aria-label={`Move ${label}`}
      className={cn(
        "relative z-10 grid size-10 shrink-0 cursor-grab touch-manipulation place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:size-8",
        className,
      )}
    >
      <GripVerticalIcon className="size-4" aria-hidden="true" />
    </button>
  );
}

/**
 * The box that ticks a card for a bulk move: a real checkbox, as large as a thumb needs (the input fills the 40 px label on a phone, and is
 * drawn as the small box inside it).
 */
export function Tick({ label, checked, onChange, className }: { label: string; checked: boolean; onChange: (checked: boolean) => void; className?: string }) {
  return (
    <label className={cn("relative z-10 grid size-10 shrink-0 cursor-pointer place-items-center md:size-8", className)}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        aria-label={`Select ${label}`}
        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
      />
      <span className="grid size-5 place-items-center rounded-[4px] border border-input bg-background text-primary-foreground peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring md:size-4">
        <CheckIcon className={cn("size-3.5", !checked && "hidden")} aria-hidden="true" />
      </span>
    </label>
  );
}
