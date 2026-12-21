import { chooseBucket, previousDateRange, resolveDateRange, STATS_PERIODS } from '@/modules/stats';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TODAY = new Date(2026, 11, 15, 14, 30, 0, 0); // Dec 15, 2026 14:30 local

describe('stats periods (#338)', () => {
  test('Given spans of 35, 36, 190, 191, 400 and 401 days, when calling chooseBucket, then day, week, week, month, month and quarter are returned (#114)', () => {
    const start = new Date(2026, 0, 1, 0, 0, 0, 0);
    const span = (days: number) => new Date(start.getTime() + days * MS_PER_DAY);

    expect(chooseBucket(start, span(35))).toBe('day');
    expect(chooseBucket(start, span(36))).toBe('week');
    expect(chooseBucket(start, span(190))).toBe('week');
    expect(chooseBucket(start, span(191))).toBe('month');
    expect(chooseBucket(start, span(400))).toBe('month');
    expect(chooseBucket(start, span(401))).toBe('quarter');
    // Same-day or inverted ranges clamp to at least 1 day -> day.
    expect(chooseBucket(start, start)).toBe('day');
    expect(chooseBucket(span(5), start)).toBe('day');
  });

  test('Given a fixed clock, when resolving 1m, 3m, 6m, 1y, all and custom periods, then from, to (end of day) and bucket match expectations', () => {
    expect(STATS_PERIODS).toEqual(['1m', '3m', '6m', '1y', 'all', 'custom']);

    const endOfToday = new Date(2026, 11, 15, 23, 59, 59, 999);

    const oneMonth = resolveDateRange('1m', TODAY);
    expect(oneMonth.from).toEqual(new Date(2026, 10, 18, 0, 0, 0, 0));
    expect(oneMonth.to).toEqual(endOfToday);
    expect(oneMonth.bucket).toBe('day');

    const threeMonths = resolveDateRange('3m', TODAY);
    expect(threeMonths.from).toEqual(new Date(2026, 9, 1, 0, 0, 0, 0));
    expect(threeMonths.to).toEqual(endOfToday);
    expect(threeMonths.bucket).toBe('week');

    const sixMonths = resolveDateRange('6m', TODAY);
    expect(sixMonths.from).toEqual(new Date(2026, 6, 1, 0, 0, 0, 0));
    expect(sixMonths.to).toEqual(endOfToday);
    expect(sixMonths.bucket).toBe('week');

    const oneYear = resolveDateRange('1y', TODAY);
    expect(oneYear.from).toEqual(new Date(2026, 0, 1, 0, 0, 0, 0));
    expect(oneYear.to).toEqual(endOfToday);
    expect(oneYear.bucket).toBe('month');

    // `all` without earliestWorkout falls back to 1 year earlier (first of that month).
    const allFallback = resolveDateRange('all', TODAY);
    expect(allFallback.from).toEqual(new Date(2025, 11, 1, 0, 0, 0, 0));
    expect(allFallback.to).toEqual(endOfToday);
    expect(allFallback.bucket).toBe('month');

    // `all` with an older earliestWorkout (> 400 days) chooses quarter buckets.
    const allOld = resolveDateRange('all', TODAY, { earliestWorkout: new Date(2024, 5, 10, 18, 0) });
    expect(allOld.from).toEqual(new Date(2024, 5, 10, 0, 0, 0, 0));
    expect(allOld.to).toEqual(endOfToday);
    expect(allOld.bucket).toBe('quarter');

    // `custom` with explicit bounds uses startOfDay(from), endOfDay(to), and chooseBucket.
    const customShort = resolveDateRange('custom', TODAY, {
      customFrom: new Date(2026, 10, 1, 9, 15),
      customTo: new Date(2026, 10, 20, 10, 0),
    });
    expect(customShort.from).toEqual(new Date(2026, 10, 1, 0, 0, 0, 0));
    expect(customShort.to).toEqual(new Date(2026, 10, 20, 23, 59, 59, 999));
    expect(customShort.bucket).toBe('day');

    // `custom` with customFrom after customTo clamps from to startOfDay(to).
    const customInverted = resolveDateRange('custom', TODAY, {
      customFrom: new Date(2026, 10, 25, 12, 0),
      customTo: new Date(2026, 10, 10, 12, 0),
    });
    expect(customInverted.from).toEqual(new Date(2026, 10, 10, 0, 0, 0, 0));
    expect(customInverted.to).toEqual(new Date(2026, 10, 10, 23, 59, 59, 999));
    expect(customInverted.bucket).toBe('day');

    // `custom` without customFrom falls back to the 3m window.
    const customDefault = resolveDateRange('custom', TODAY);
    expect(customDefault.from).toEqual(new Date(2026, 9, 1, 0, 0, 0, 0));
    expect(customDefault.to).toEqual(endOfToday);
    expect(customDefault.bucket).toBe('week');
  });

  test('Given a resolved date range, when calling previousDateRange, then the preceding range has equal length and does not overlap', () => {
    const current = resolveDateRange('1m', TODAY);
    const prev = previousDateRange(current);

    expect(prev.to.getTime()).toBe(current.from.getTime() - 1);
    expect(prev.to.getTime() - prev.from.getTime()).toBe(current.to.getTime() - current.from.getTime());
    expect(prev.to.getTime()).toBeLessThan(current.from.getTime());

    // Zero-length range still gets a non-overlapping 1-day previous span.
    const point = new Date(2026, 11, 10, 12, 0, 0, 0);
    const prevPoint = previousDateRange({ from: point, to: point });
    expect(prevPoint.to.getTime()).toBe(point.getTime() - 1);
    expect(prevPoint.to.getTime() - prevPoint.from.getTime()).toBe(MS_PER_DAY);
  });
});
