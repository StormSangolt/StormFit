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

/** Height of the area at the top and bottom of the overlay where a dragged row scrolls the list. */
const SCROLL_ZONE = 88;
/** Finger travel towards an edge before it scrolls, so just grabbing a row near the edge does not. */
const SCROLL_START = 8;
/** Scroll speed at the start of the zone and at the edge itself, in points per second. */
const SCROLL_MIN = 60;
const SCROLL_MAX = 520;

/**
 * Scroll speed in points per second while a row is held: positive down the list, negative up,
 * 0 away from the edges. `center` is the held row's center in the overlay, `dy` the finger's
 * travel since the row was grabbed. Faster the closer to the edge. An overlay too low to leave
 * room between the zones (a new routine) never scrolls: its rows show below it anyway.
 */
export function dragScrollSpeed(center: number, height: number, dy: number): number {
  if (height < 3 * SCROLL_ZONE) return 0;
  const speed = (depth: number) => SCROLL_MIN + (SCROLL_MAX - SCROLL_MIN) * Math.min(1, depth / SCROLL_ZONE);
  const intoBottom = center - (height - SCROLL_ZONE);
  if (dy > SCROLL_START && intoBottom > 0) return speed(intoBottom);
  const intoTop = SCROLL_ZONE - center;
  if (dy < -SCROLL_START && intoTop > 0) return -speed(intoTop);
  return 0;
}

/**
 * How far the list may scroll while dragging: until the first or last row is one row from the
 * edge, where the finger can reach it. 0 in a direction where every row already shows.
 */
export function dragScrollBounds(anchorTop: number, anchorIndex: number, count: number, rowHeight: number, height: number) {
  const firstTop = anchorTop - anchorIndex * rowHeight;
  const lastBottom = anchorTop + (count - anchorIndex) * rowHeight;
  return { min: Math.min(0, firstTop - rowHeight), max: Math.max(0, lastBottom + rowHeight - height) };
}
