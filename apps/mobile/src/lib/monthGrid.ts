/** Local calendar days: a month as Monday-first cells, and a stable key per day. */

/** Formats a Date as local YYYY-MM-DD so calendar days match the user's wall clock. */
export function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns a flat array of day numbers (1..daysInMonth) prefixed with `null`
 * placeholders so column 0 is always Monday and column 6 is Sunday.
 */
export function buildMonthGrid(year: number, monthIndex: number): (number | null)[] {
  const firstDay = new Date(year, monthIndex, 1).getDay(); // 0 = Sun
  const mondayOffset = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < mondayOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  return cells;
}

/**
 * Splits month cells into weeks of exactly seven, the last one filled up with `null`. Draw one row per week with
 * `flex: 1` cells: seven cells of 1/7 width that wrap can round up to more than the row, so Sunday drops a line (#316).
 */
export function monthWeeks<T>(cells: readonly (T | null)[]): (T | null)[][] {
  const weeks: (T | null)[][] = [];
  for (let start = 0; start < cells.length; start += 7) {
    weeks.push(Array.from({ length: 7 }, (_, column) => cells[start + column] ?? null));
  }
  return weeks;
}
