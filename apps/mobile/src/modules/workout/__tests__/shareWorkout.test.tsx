import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { PixelRatio } from 'react-native';
import type Svg from 'react-native-svg';

import type { ExerciseType, SetKind } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { WorkoutDetailScreen, type WorkoutSet, type WorkoutView } from '@/modules/workout';

import { breakTitle, SHARE_ROWS, shareCardContent, titleSize } from '../shareContent';

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: jest.fn().mockImplementation((_folder: string, name: string) => ({
    uri: `file://cache/${name}`,
    create: jest.fn(),
    write: jest.fn(async () => undefined),
  })),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const START = new Date('2026-12-10T17:00:00.000Z');
const END = new Date('2026-12-10T17:48:00.000Z');

type SetInput = [weightKg: number | null, reps: number | null, kind?: SetKind, done?: boolean];

function exercise(n: number, name: string, sets: SetInput[], type: ExerciseType = 'weight_reps') {
  return {
    id: `we-${n}`,
    exerciseId: `ex-${n}`,
    position: n,
    notes: 'Vondt i skulderen',
    name,
    type,
    artwork: { primaryMuscle: null, equipment: null } as never,
    defaultRestSec: 90,
    sets: sets.map(
      ([weightKg, reps, setKind = 'normal', done = true], i): WorkoutSet => ({
        id: `s-${n}-${i}`,
        position: i,
        setKind,
        weightKg,
        reps,
        durationS: null,
        distanceM: null,
        completedAt: done ? START : null,
      }),
    ),
  };
}

const workout = (exercises: ReturnType<typeof exercise>[], title: string | null = 'Push'): WorkoutView =>
  ({
    id: 'w-1',
    userId: 'u-1',
    routineId: null,
    title,
    notes: 'Tung dag',
    visibility: 'private',
    startedAt: START,
    endedAt: END,
    bodyWeightKg: 82,
    exercises,
  }) as unknown as WorkoutView;

const BENCH = exercise(1, 'Benkpress', [[60, 12, 'warmup'], [100, 5], [102.5, 3], [102.5, 4], [110, 1, 'normal', false]]);
const content = (w: WorkoutView) => shareCardContent(w, 'Oppsummering', 'kg', 'nb');

describe('what the shared picture says', () => {
  test('Given a finished workout, then it has the time, volume, working sets and wind', () => {
    expect(content(workout([BENCH]))).toMatchObject({ title: ['Push'], step: 1, duration: '48:00', sets: '3', more: 0 });
    expect(content(workout([BENCH])).volume.replace(/\s/g, ' ')).toBe('1 217,5 kg');
  });

  test('Given warmups and unticked sets, then the best set is the heaviest working set with the most reps', () => {
    expect(content(workout([BENCH])).exercises).toEqual([{ id: 'we-1', name: 'Benkpress', best: '102,5 kg × 4' }]);
  });

  test('Given an assisted exercise, then the best set is the one with the least help', () => {
    const dips = exercise(1, 'Dips', [[30, 8], [10, 5]], 'bodyweight_assisted');
    expect(content(workout([dips])).exercises[0]!.best).toMatch(/10 kg × 5$/);
  });

  test('Given an exercise without working sets, then it is left out', () => {
    expect(content(workout([BENCH, exercise(2, 'Knebøy', [[60, 5, 'warmup']])])).exercises).toHaveLength(1);
  });

  test('Given more exercises than there is room for, then the last row counts the rest', () => {
    const many = (n: number) => workout(Array.from({ length: n }, (_, i) => exercise(i, `Øvelse ${i}`, [[50, 5]])));
    expect(content(many(SHARE_ROWS))).toMatchObject({ more: 0, exercises: { length: SHARE_ROWS } });
    expect(content(many(SHARE_ROWS + 1))).toMatchObject({ more: 2, exercises: { length: SHARE_ROWS - 1 } });
  });

  test('Given notes and body weight, then they are not in the picture', () => {
    expect(JSON.stringify(content(workout([BENCH])))).not.toMatch(/Vondt|Tung dag|82/);
  });

  test('Given a long title, then it is broken at a space into at most two lines', () => {
    expect(breakTitle('  Push  ')).toEqual(['Push']);
    expect(breakTitle('Overkropp med tung benkpress')).toEqual(['Overkropp med', 'tung benkpress']);
    expect(breakTitle('Overkropp med tung benkpress og skuldre')).toEqual(['Overkropp med', 'tung benkpress o…']);
    expect(breakTitle('Skulderpressogbrystpressøkt')).toEqual(['Skulderpressogbr…']);
  });

  test('Given a wide title or a long best set, then the text is made to fit', () => {
    expect(titleSize(['Push'])).toBe(82);
    // Drawn at 82 this line is 1013 units wide, with room for 912.
    expect(titleSize(['BRYST OG TRICEPS'])).toBeLessThan(74);
    const run = exercise(1, 'A'.repeat(40), [[102.5, 12]]);
    const row = content(workout([run])).exercises[0]!;
    expect(row.name.length + row.best.length).toBeLessThan(43);
  });

  test('Given no title, then the usual name is used', () => {
    expect(content(workout([BENCH], null)).title).toEqual(['Oppsummering']);
  });
});

describe('sharing a workout', () => {
  let share: jest.SpyInstance;
  const sharing = (works: boolean) => {
    share = jest
      .spyOn(jest.requireActual('../sharePicture') as typeof import('../sharePicture'), 'sharePicture')
      .mockImplementation(async () => (works ? { ok: true, value: true } : { ok: false, code: 'SP-WORKOUT-012' }));
  };
  afterEach(() => share.mockRestore());

  const open = async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen workout={workout([BENCH])} onBack={jest.fn()} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Del bilde av økta' }));
  };

  test('Given a finished workout, when I press share and then «Del bilde», then the picture is shared', async () => {
    sharing(true);
    await open();
    await fireEvent.press(screen.getByTestId('share-submit'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Kunne ikke dele/)).toBeNull();
  });

  test('Given sharing fails, then the sheet stays and says so with the code', async () => {
    sharing(false);
    await open();
    await fireEvent.press(screen.getByTestId('share-submit'));
    expect(await screen.findByText('Kunne ikke dele bildet. (SP-WORKOUT-012)')).toBeTruthy();
  });

  test('Given the preview is smaller than the file, then the saved drawing has the size of the file', async () => {
    sharing(true);
    await open();
    await fireEvent.press(screen.getByTestId('share-submit'));
    const [svg, width, height] = share.mock.calls[0] as [Svg, number, number];
    expect([svg.props.width, svg.props.height].map((side) => Number(side) * PixelRatio.get())).toEqual([width, height]);
  });

  test('Given the sheet, when I pick another color, then it is the chosen one', async () => {
    sharing(true);
    await open();
    await fireEvent.press(screen.getByTestId('share-accent-flame'));
    expect(screen.getByTestId('share-accent-flame').props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByTestId('share-accent-blue').props.accessibilityState).toEqual({ checked: false });
  });
});

describe('the picture file', () => {
  const { sharePicture } = jest.requireActual('../sharePicture') as typeof import('../sharePicture');
  const svg = (base64?: string) => ({ toDataURL: jest.fn((done: (data?: string) => void) => done(base64)) }) as unknown as Svg;
  beforeEach(() => jest.clearAllMocks());

  test('Given a drawing, then it is saved as PNG in the cache and handed to the share menu', async () => {
    expect(await sharePicture(svg('AA\nBB'), 1080, 1350, 'Del økta')).toEqual({ ok: true, value: true });
    const file = jest.mocked(File).mock.results[0]!.value as { write: jest.Mock };
    expect(file.write).toHaveBeenCalledWith('AABB', { encoding: 'base64' });
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file://cache/stormfit-workout.png', expect.objectContaining({ mimeType: 'image/png' }));
  });

  test('Given a phone that cannot share, then nothing is saved', async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    expect(await sharePicture(svg('AAAA'), 1080, 1350, 'Del økta')).toEqual({ ok: true, value: false });
    expect(File).not.toHaveBeenCalled();
  });

  test('Given the drawing gives no picture, then the failure has a code', async () => {
    expect(await sharePicture(svg(undefined), 1080, 1350, 'Del økta')).toEqual({ ok: false, code: 'SP-WORKOUT-012' });
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });
});
