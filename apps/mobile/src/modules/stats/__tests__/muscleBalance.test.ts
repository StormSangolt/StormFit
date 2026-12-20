import { muscleBalance, type BalanceRegion } from '@/modules/stats';

describe('Muscle balance (#55 del 1, #307)', () => {
  test('Given muscle counts across all regions, when calling muscleBalance, then sets per region and percentages summing to 100 are returned', () => {
    const balance = muscleBalance({
      chest: 4,
      lats: 2,
      upper_back: 1,
      lower_back: 1,
      traps: 1,
      quadriceps: 3,
      hamstrings: 1,
      glutes: 1,
      calves: 1,
      abductors: 1,
      adductors: 1,
      shoulders: 2,
      biceps: 1,
      triceps: 1,
      forearms: 1,
      abdominals: 2,
    });

    expect(balance.regions).toEqual({
      chest: 4,
      back: 5,
      legs: 8,
      shoulders: 2,
      arms: 3,
      core: 2,
    });
    expect(balance.upperPct).toBe(64);
    expect(balance.lowerPct).toBe(36);
    expect(balance.upperPct + balance.lowerPct).toBe(100);
    expect(balance.pushPct).toBe(58);
    expect(balance.pullPct).toBe(42);
    expect(balance.pushPct + balance.pullPct).toBe(100);
  });

  test('Given no muscle counts, when calling muscleBalance, then every region is 0 and the ratios are 0/0', () => {
    expect(muscleBalance({})).toEqual({
      regions: { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0 },
      upperPct: 0,
      lowerPct: 0,
      pushPct: 0,
      pullPct: 0,
    });
  });

  test('Given every Hevy muscle name, when calling muscleBalance, then each muscle is grouped into its region', () => {
    const musclesByRegion: Record<BalanceRegion, string[]> = {
      chest: ['chest'],
      back: ['lats', 'upper_back', 'lower_back', 'traps'],
      legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors'],
      shoulders: ['shoulders'],
      arms: ['biceps', 'triceps', 'forearms'],
      core: ['abdominals'],
    };

    for (const [region, muscles] of Object.entries(musclesByRegion) as [BalanceRegion, string[]][]) {
      const counts = Object.fromEntries(muscles.map((muscle) => [muscle, 1]));
      const balance = muscleBalance(counts);

      for (const other of Object.keys(musclesByRegion) as BalanceRegion[]) {
        expect(balance.regions[other]).toBe(other === region ? muscles.length : 0);
      }
    }
  });

  test('Given unknown muscles, when calling muscleBalance, then they are not counted', () => {
    const balance = muscleBalance({ cardio: 4, full_body: 2, neck: 1, other: 3 });

    expect(balance).toEqual({
      regions: { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0 },
      upperPct: 0,
      lowerPct: 0,
      pushPct: 0,
      pullPct: 0,
    });
  });

  test('Given only leg exercises, when calling muscleBalance, then upper body is 0 % and lower body is 100 %', () => {
    const balance = muscleBalance({ quadriceps: 3, hamstrings: 1, glutes: 1 });

    expect(balance.regions.legs).toBe(5);
    expect(balance.upperPct).toBe(0);
    expect(balance.lowerPct).toBe(100);
    expect(balance.pushPct).toBe(0);
    expect(balance.pullPct).toBe(0);
  });
});
