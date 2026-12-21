/** Stats periods and time buckets: resolves a period to a date range and picks day, week, month or quarter buckets. */
export type StatsPeriod = "1m" | "3m" | "6m" | "1y" | "all" | "custom";
export type TimeBucket = "day" | "week" | "month" | "quarter";

export const STATS_PERIODS: readonly StatsPeriod[] = [
  "1m",
  "3m",
  "6m",
  "1y",
  "all",
  "custom",
];

export interface ResolvedDateRange {
  from: Date;
  to: Date;
  bucket: TimeBucket;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0,
  );
}

function endOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999,
  );
}

/** Picks an appropriate aggregation bucket based on the span length in days. */
export function chooseBucket(from: Date, to: Date): TimeBucket {
  const days = Math.max(
    1,
    Math.round((to.getTime() - from.getTime()) / MS_PER_DAY),
  );
  // Enough points that short periods do not all look alike: ~30 days, ~13–26 weeks, 12 months.
  if (days <= 35) return "day";
  if (days <= 190) return "week";
  if (days <= 400) return "month";
  return "quarter";
}

/**
 * Resolves a named period or custom from/to bounds into concrete local timestamps and chart bucketing.
 * For `'all'`, `earliestWorkout` anchors the start date (or falls back to 1 year before `today`).
 */
export function resolveDateRange(
  period: StatsPeriod,
  today: Date,
  options: {
    customFrom?: Date;
    customTo?: Date;
    earliestWorkout?: Date | null;
  } = {},
): ResolvedDateRange {
  const to = endOfDay(
    period === "custom" && options.customTo ? options.customTo : today,
  );

  if (period === "custom" && options.customFrom) {
    const rawFrom = startOfDay(options.customFrom);
    const from = rawFrom.getTime() <= to.getTime() ? rawFrom : startOfDay(to);
    return { from, to, bucket: chooseBucket(from, to) };
  }

  let from: Date;
  switch (period) {
    case "1m":
      from = startOfDay(
        new Date(today.getFullYear(), today.getMonth(), today.getDate() - 27),
      );
      return { from, to, bucket: chooseBucket(from, to) };
    case "3m":
      from = startOfDay(new Date(today.getFullYear(), today.getMonth() - 2, 1));
      return { from, to, bucket: chooseBucket(from, to) };
    case "6m":
      from = startOfDay(new Date(today.getFullYear(), today.getMonth() - 5, 1));
      return { from, to, bucket: chooseBucket(from, to) };
    case "1y":
      from = startOfDay(
        new Date(today.getFullYear(), today.getMonth() - 11, 1),
      );
      return { from, to, bucket: chooseBucket(from, to) };
    case "all": {
      const anchor =
        options.earliestWorkout ??
        new Date(today.getFullYear() - 1, today.getMonth(), 1);
      from = startOfDay(anchor);
      return { from, to, bucket: chooseBucket(from, to) };
    }
    case "custom": {
      from = startOfDay(new Date(today.getFullYear(), today.getMonth() - 2, 1));
      return { from, to, bucket: chooseBucket(from, to) };
    }
  }
}

/** Returns the immediately preceding date range of equal duration, for period-over-period comparisons. */
export function previousDateRange(range: { from: Date; to: Date }): {
  from: Date;
  to: Date;
} {
  const spanMs = Math.max(
    MS_PER_DAY,
    range.to.getTime() - range.from.getTime(),
  );
  const prevTo = new Date(range.from.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - spanMs);
  return { from: prevFrom, to: prevTo };
}
