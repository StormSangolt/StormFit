/** Returns a copy of `items` with the item at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  const [item] = out.splice(from, 1);
  if (item === undefined) return out;
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}

/** The index a dragged row lands on after moving `dy` points, with rows `rowHeight` tall. */
export function dropIndex(from: number, dy: number, rowHeight: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(dy / rowHeight)));
}

/**
 * How far (in rows) the row at `index` shifts while the row at `from` is
 * dragged over `to`: rows between them make room by moving one step.
 */
export function shiftFor(index: number, from: number, to: number): number {
  'worklet'; // runs inside useAnimatedStyle on the UI thread
  if (index === from) return 0;
  if (from < to && index > from && index <= to) return -1;
  if (from > to && index < from && index >= to) return 1;
  return 0;
}

/**
 * Where a drag ends: the drop index, or null when nothing should be saved
 * (the gesture was cancelled, or the row is back on its own place).
 */
export function planDrop(from: number, dy: number, rowHeight: number, count: number, canceled: boolean): number | null {
  if (canceled) return null;
  const to = dropIndex(from, dy, rowHeight, count);
  return to === from ? null : to;
}

/**
 * A row's offset from the anchor, in rows. While dragging (`held` >= 0) the
 * rows in between make room; after a drop the new order needs no shift, so
 * every row stays where it was while the layer fades out.
 */
export function rowOffset(index: number, anchorIndex: number, held: number, target: number): number {
  'worklet';
  return index - anchorIndex + (held < 0 ? 0 : shiftFor(index, held, target));
}
