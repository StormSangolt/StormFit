import { summarizeBodyWeight, weightOn } from '../bodyWeight';

const DEC_1 = new Date('2026-12-01T08:00:00.000Z');
const DEC_5 = new Date('2026-12-05T08:00:00.000Z');
const DEC_10 = new Date('2026-12-10T08:00:00.000Z');
const DEC_15 = new Date('2026-12-15T08:00:00.000Z');
const NOV_30 = new Date('2026-11-30T08:00:00.000Z');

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

  test('Given measurements, when asking for weight on a date, then the last measurement on or before that date is returned', () => {
    const entries = [
      { date: DEC_10, weightKg: 78 },
      { date: DEC_1, weightKg: 80 },
    ];

    expect(weightOn(entries, DEC_5)).toBe(80);
    expect(weightOn(entries, DEC_1)).toBe(80);
    expect(weightOn(entries, DEC_10)).toBe(78);
    expect(weightOn(entries, DEC_15)).toBe(78);
    expect(weightOn(entries, NOV_30)).toBeNull();
    expect(weightOn([], DEC_15)).toBeNull();
  });

  test('Given a morning weigh-in and a midnight or earlier same-day query, when summarizing or querying weightOn, then same-day measurements are included and tiny diffs avoid -0', () => {
    const morning = new Date(2026, 11, 10, 8, 30, 0);
    const midnight = new Date(2026, 11, 10, 0, 0, 0);
    const earlyWorkout = new Date(2026, 11, 10, 7, 0, 0);
    const entries = [
      { date: new Date(2026, 11, 1, 8, 0, 0), weightKg: 80.001 },
      { date: morning, weightKg: 80.0 },
    ];

    const summary = summarizeBodyWeight(entries, midnight);
    expect(summary.latest).toBe(80);
    expect(Object.is(summary.changeKg, 0)).toBe(true);
    expect(weightOn(entries, earlyWorkout)).toBe(80);
  });
});
