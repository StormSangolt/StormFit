import { bodyWeightTrend, summarizeBodyWeight } from '../bodyWeight';

const DEC_1 = new Date('2026-12-01T08:00:00.000Z');
const DEC_10 = new Date('2026-12-10T08:00:00.000Z');
const DEC_15 = new Date('2026-12-15T08:00:00.000Z');

describe('Body weight summary (#334)', () => {
  test('Given 80 kg on Dec 1 and 78 kg on Dec 10, when summarizing, then latest, change, min, max and sorted points are returned', () => {
    const summary = summarizeBodyWeight(
      [
        { date: DEC_10, weightKg: 78 },
        { date: DEC_1, weightKg: 80 },
      ],
      DEC_15,
    );

    expect(summary).toEqual({
      latest: 78,
      changeKg: -2,
      min: 78,
      max: 80,
      points: [
        { date: DEC_1, weightKg: 80 },
        { date: DEC_10, weightKg: 78 },
      ],
    });
  });

  test('Given no measurements, when summarizing, then the fields are null and points empty', () => {
    expect(summarizeBodyWeight([], DEC_15)).toEqual({
      latest: null,
      changeKg: null,
      min: null,
      max: null,
      points: [],
    });
  });

  test('Given a single measurement, when summarizing, then change is 0 and min equals max', () => {
    const summary = summarizeBodyWeight([{ date: DEC_1, weightKg: 80 }], DEC_15);
    expect(summary.latest).toBe(80);
    expect(summary.changeKg).toBe(0);
    expect(summary.min).toBe(80);
    expect(summary.max).toBe(80);
  });

  test('Given measurements after today, when summarizing, then only measurements up to today are included', () => {
    const summary = summarizeBodyWeight(
      [
        { date: DEC_1, weightKg: 80 },
        { date: DEC_10, weightKg: 78 },
        { date: DEC_15, weightKg: 76 },
      ],
      DEC_10,
    );

    expect(summary.latest).toBe(78);
    expect(summary.changeKg).toBe(-2);
    expect(summary.points).toEqual([
      { date: DEC_1, weightKg: 80 },
      { date: DEC_10, weightKg: 78 },
    ]);
  });

  test('Given a morning weigh-in and a midnight same-day query, when summarizing, then same-day measurements are included and tiny diffs avoid -0', () => {
    const morning = new Date(2026, 11, 10, 8, 30, 0);
    const midnight = new Date(2026, 11, 10, 0, 0, 0);
    const entries = [
      { date: new Date(2026, 11, 1, 8, 0, 0), weightKg: 80.001 },
      { date: morning, weightKg: 80.0 },
    ];

    const summary = summarizeBodyWeight(entries, midnight);
    expect(summary.latest).toBe(80);
    expect(Object.is(summary.changeKg, 0)).toBe(true);
  });
});

/** Local morning of a day in December 2026. */
const dec = (day: number) => new Date(2026, 11, day, 8);

describe('Body weight trend (#212)', () => {
  test('Given a weight that swings from day to day, when smoothing, then each point is the average of the 7 days ending on it', () => {
    const weights = [80, 81, 79, 80, 82, 78, 80, 73];
    const { points, latestTrendKg } = bodyWeightTrend(
      weights.map((weightKg, index) => ({ date: dec(index + 1), weightKg })),
      dec(8),
    );

    expect(points[0]!.trendKg).toBe(80);
    expect(points[1]!.trendKg).toBe(80.5);
    expect(points[6]!.trendKg).toBe(80);
    // Day 8 leaves out day 1: (81 + 79 + 80 + 82 + 78 + 80 + 73) / 7.
    expect(points[7]!.trendKg).toBe(79);
    expect(latestTrendKg).toBe(79);
  });

  test('Given days without a measurement, when smoothing, then only measured days within the 7 calendar days count', () => {
    const { points } = bodyWeightTrend(
      [
        { date: dec(12), weightKg: 76 },
        { date: dec(1), weightKg: 80 },
        { date: dec(7), weightKg: 78 },
        { date: dec(8), weightKg: 77 },
      ],
      dec(12),
    );

    expect(points.map((p) => p.trendKg)).toEqual([80, 79, 77.5, 77]);
  });

  test('Given a steady loss with gaps, when reading the change per week, then the gaps do not change it', () => {
    const entries = [1, 2, 5, 11, 12, 20].map((day) => ({ date: dec(day), weightKg: 80 - day * 0.1 }));

    expect(bodyWeightTrend(entries, dec(20)).weeklyChangeKg).toBeCloseTo(-0.7);
  });

  test('Given older measurements with another direction, when reading the change per week, then only the last 4 weeks count', () => {
    const entries = [
      { date: new Date(2026, 9, 1, 8), weightKg: 60 },
      { date: dec(1), weightKg: 70 }, // 28 days before the 29th, just outside
      { date: dec(2), weightKg: 80 },
      { date: dec(16), weightKg: 81 },
    ];

    expect(bodyWeightTrend(entries, dec(29)).weeklyChangeKg).toBeCloseTo(0.5);
  });

  test('Given few measurements, when reading the trend, then the change per week waits for measurements a week apart', () => {
    expect(bodyWeightTrend([], dec(10))).toEqual({ points: [], latestTrendKg: null, weeklyChangeKg: null });

    const one = bodyWeightTrend([{ date: dec(1), weightKg: 80 }], dec(10));
    expect(one.latestTrendKg).toBe(80);
    expect(one.weeklyChangeKg).toBeNull();

    const sixDays = [
      { date: dec(1), weightKg: 80 },
      { date: dec(7), weightKg: 79 },
    ];
    expect(bodyWeightTrend(sixDays, dec(10)).weeklyChangeKg).toBeNull();

    const aWeek = [
      { date: dec(1), weightKg: 80 },
      { date: dec(8), weightKg: 79 },
    ];
    expect(bodyWeightTrend(aWeek, dec(10)).weeklyChangeKg).toBeCloseTo(-1);
  });

  test('Given only measurements older than 4 weeks, when reading the change per week, then there is none', () => {
    const old = [
      { date: new Date(2026, 8, 1, 8), weightKg: 80 },
      { date: new Date(2026, 8, 20, 8), weightKg: 78 },
    ];

    expect(bodyWeightTrend(old, dec(20)).weeklyChangeKg).toBeNull();
  });

  test('Given two measurements on one day and one after today, when smoothing, then the day counts once and the later one is left out', () => {
    const { points, latestTrendKg } = bodyWeightTrend(
      [
        { date: dec(1), weightKg: 80 },
        { date: dec(2), weightKg: 77 },
        { date: dec(2), weightKg: 79 },
        { date: dec(9), weightKg: 60 },
      ],
      dec(2),
    );

    expect(points).toHaveLength(3);
    expect(latestTrendKg).toBe(79);
  });

  test('Given the clock changes between two measurements, when counting days, then the 7 calendar days still hold', () => {
    const { points } = bodyWeightTrend(
      [
        { date: new Date(2026, 9, 20, 0, 30), weightKg: 80 },
        { date: new Date(2026, 9, 26, 23, 30), weightKg: 78 },
        { date: new Date(2026, 9, 27, 0, 30), weightKg: 76 },
      ],
      new Date(2026, 9, 27, 12),
    );

    expect(points.map((p) => p.trendKg)).toEqual([80, 79, 77]);
  });
});
