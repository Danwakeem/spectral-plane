import { KeyboardCode, type KeyboardCoordinateGetter } from "@dnd-kit/core";

const ARROWS: string[] = [KeyboardCode.Up, KeyboardCode.Down, KeyboardCode.Left, KeyboardCode.Right];

/**
 * Where a picked-up card goes when an arrow key is pressed: straight to the next place it may be dropped in that direction (a folder, or a
 * step of the path above), not a few pixels, so that the whole thing is a few key presses. Any other key does nothing here.
 */
export const folderKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, droppableContainers, collisionRect }, currentCoordinates }) => {
  if (!ARROWS.includes(event.code) || !collisionRect || !active) return undefined;
  event.preventDefault();
  const from = { x: collisionRect.left + collisionRect.width / 2, y: collisionRect.top + collisionRect.height / 2 };
  const vertical = event.code === KeyboardCode.Up || event.code === KeyboardCode.Down;
  let best: { dx: number; dy: number; score: number } | null = null;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const dx = rect.left + rect.width / 2 - from.x;
    const dy = rect.top + rect.height / 2 - from.y;
    const along = event.code === KeyboardCode.Down ? dy : event.code === KeyboardCode.Up ? -dy : event.code === KeyboardCode.Right ? dx : -dx;
    if (along <= 4) continue;
    const across = Math.abs(vertical ? dx : dy);
    const score = along + across * 2;
    if (best === null || score < best.score) best = { dx, dy, score };
  }
  return best === null ? undefined : { x: currentCoordinates.x + best.dx, y: currentCoordinates.y + best.dy };
};
