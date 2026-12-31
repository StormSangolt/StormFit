/** The pressure map behind the screens: where the lines run, as SVG paths. Pure, so the same wind always gives the same map. */

export const MAP_WIDTH = 720;
export const MAP_HEIGHT = 1100;
const CELL = 20;
const COLUMNS = MAP_WIDTH / CELL + 1;
const ROWS = MAP_HEIGHT / CELL + 1;
/** Pressure between two lines. */
const STEP = 0.17;
/** Every fifth line is drawn heavier, as on a weather map. */
const HEAVY = 5;

export interface IsobarPaths {
  thin: string;
  heavy: string;
}

/** Trainings in a week that give a full storm. */
export const STORM_WORKOUTS = 5;

export type WindStep = 0 | 1 | 2 | 3 | 4 | 5;

/** How hard it blows, 0 (still air) to 1 (storm), for the number of workouts this week. */
export function windFor(workoutsThisWeek: number): number {
  return windStep(workoutsThisWeek) / STORM_WORKOUTS;
}

/** The same as a whole step, 0 (still air) to 5 (storm): picks the wind barb and the name (`wind.<step>`). */
export function windStep(workoutsThisWeek: number): WindStep {
  return Math.min(Math.max(Math.floor(workoutsThisWeek), 0), STORM_WORKOUTS) as WindStep;
}

/** The wind of one workout: it picks up as sets are done, and a full storm is `total` sets. Whole steps, so few maps are drawn. */
export function windForSets(done: number, total: number): number {
  return total <= 0 ? 0 : Math.floor((Math.min(Math.max(done, 0), total) / total) * STORM_WORKOUTS) / STORM_WORKOUTS;
}

/** Working sets for each step up the wind scale. */
const SETS_PER_STEP = 5;

/** How hard a finished workout blew: 1–5 working sets are a light wind, more than 20 a storm. */
export function windStepForSets(workingSets: number): WindStep {
  return windStep(Math.ceil(workingSets / SETS_PER_STEP));
}

function pressure(x: number, y: number, wind: number): number {
  const near = Math.exp(-(x * x + y * y) * 1.6);
  const turn = wind * 2.6 * near;
  const u = x * Math.cos(turn) - y * Math.sin(turn);
  const v = x * Math.sin(turn) + y * Math.cos(turn);
  const calm = Math.sin(u * 2.3 + 0.6 * Math.sin(v * 1.9)) * 0.42 + Math.sin(v * 2.9 + 1.3 + 0.5 * Math.sin(u * 2.6)) * 0.34;
  const gusts = Math.sin(u * 6.1 + v * 2.2) * Math.sin(v * 5.3) * 0.34 * wind;
  return calm + gusts - wind * 1.9 * near;
}

type Point = readonly [number, number];

/** Marching squares for one pressure level, joined into long lines. Points lie on grid edges, numbered 2·cell (top) and 2·cell+1 (left). */
function trace(field: Float64Array, level: number): Point[][] {
  const at = (r: number, c: number) => field[r * COLUMNS + c]!;
  const points = new Map<number, Point>();
  const links = new Map<number, number[]>();
  const share = (a: number, b: number) => (level - a) / (b - a);
  const top = (r: number, c: number) => {
    const id = 2 * (r * COLUMNS + c);
    if (!points.has(id)) points.set(id, [(c + share(at(r, c), at(r, c + 1))) * CELL, r * CELL]);
    return id;
  };
  const left = (r: number, c: number) => {
    const id = 2 * (r * COLUMNS + c) + 1;
    if (!points.has(id)) points.set(id, [c * CELL, (r + share(at(r, c), at(r + 1, c))) * CELL]);
    return id;
  };
  const link = (a: number, b: number) => {
    links.set(a, [...(links.get(a) ?? []), b]);
    links.set(b, [...(links.get(b) ?? []), a]);
  };
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLUMNS - 1; c++) {
      const [a, b, d, e] = [at(r, c) < level, at(r, c + 1) < level, at(r + 1, c) < level, at(r + 1, c + 1) < level];
      const crossed: number[] = [];
      if (a !== b) crossed.push(top(r, c));
      if (b !== e) crossed.push(left(r, c + 1));
      if (d !== e) crossed.push(top(r + 1, c));
      if (a !== d) crossed.push(left(r, c));
      if (crossed.length >= 2) link(crossed[0]!, crossed[1]!);
      if (crossed.length === 4) link(crossed[2]!, crossed[3]!);
    }
  }
  const seen = new Set<number>();
  const lines: Point[][] = [];
  const follow = (start: number) => {
    const line: Point[] = [];
    let next: number | undefined = start;
    while (next !== undefined) {
      seen.add(next);
      line.push(points.get(next)!);
      next = links.get(next)!.find((id) => !seen.has(id));
    }
    // Round: the last point meets the first.
    if (line.length > 2 && links.get(start)!.length === 2) line.push(line[0]!);
    lines.push(line);
  };
  // Lines that run off the map first, from their ends; what is left are rings.
  for (const [id, to] of links) if (to.length === 1 && !seen.has(id)) follow(id);
  for (const id of links.keys()) if (!seen.has(id)) follow(id);
  return lines;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Curves through the middle of each piece, so the lines bend softly on a coarse grid. */
function toPath(line: Point[]): string {
  const [first, ...rest] = line;
  if (!first || rest.length === 0) return '';
  let path = `M${round(first[0])} ${round(first[1])}`;
  rest.forEach(([x, y], i) => {
    const next = rest[i + 1];
    path += next
      ? `Q${round(x)} ${round(y)} ${round((x + next[0]) / 2)} ${round((y + next[1]) / 2)}`
      : `L${round(x)} ${round(y)}`;
  });
  return path;
}

const cache = new Map<number, IsobarPaths>();

export function isobarPaths(wind: number): IsobarPaths {
  const cached = cache.get(wind);
  if (cached) return cached;
  const field = new Float64Array(COLUMNS * ROWS);
  let low = Infinity;
  let high = -Infinity;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const value = pressure((c * CELL - MAP_WIDTH / 2) / 420, (r * CELL - MAP_HEIGHT * 0.42) / 420, wind);
      field[r * COLUMNS + c] = value;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  const paths = { thin: '', heavy: '' };
  for (let k = Math.ceil(low / STEP); k * STEP < high; k++) {
    // A hair off the exact value, so a line never runs through a grid point.
    const path = trace(field, k * STEP + 1e-7).map(toPath).join('');
    if (k % HEAVY === 0) paths.heavy += path;
    else paths.thin += path;
  }
  cache.set(wind, paths);
  return paths;
}
