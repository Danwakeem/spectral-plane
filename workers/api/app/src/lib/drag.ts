import type { Modifier } from "@dnd-kit/core";

/**
 * Keeps what is being dragged (the overlay) inside the window, so that it is never parked beyond the screen's edge where a browser may let the page pan
 * sideways to it (T-0133). The same arithmetic as @dnd-kit/modifiers' restrictToWindowEdges, which is not a dependency.
 */
export const keepInWindow: Modifier = ({ transform, draggingNodeRect, windowRect }) => {
  if (!draggingNodeRect || !windowRect) return transform;
  const x = Math.min(Math.max(transform.x, -draggingNodeRect.left), windowRect.width - draggingNodeRect.right);
  const y = Math.min(Math.max(transform.y, -draggingNodeRect.top), windowRect.height - draggingNodeRect.bottom);
  return { ...transform, x, y };
};
