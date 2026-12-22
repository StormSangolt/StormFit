import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard } from 'react-native';

import type { AppDb } from '@/db';
import { exercises, workoutExercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { getExerciseDetails, RoutineEditorScreen, type RoutineView } from '@/modules/routines';
import { createTestDb } from '@/test/createTestDb';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-0000000000aa' }));

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const SQUAT = 'cf74c86e-7c20-5f6a-a0fa-02be172fce15';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('New routine editor and multi-select exercise picker (M4b)', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
    const now = new Date('2026-12-12T12:00:00.000Z');
    db.insert(exercises)
      .values([
        {
          id: BENCH,
          hevyTemplateId: '79D0BB3A',
          name: 'Bench Press (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['chest'],
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
        },
        {
          id: SQUAT,
          hevyTemplateId: 'D04AC939',
          name: 'Squat (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['quadriceps'],
          secondaryMuscles: ['glutes'],
          equipment: 'barbell',
        },
      ])
      .run();

    // Seed a recent workout with Squat so the picker puts recently used exercises first.
    db.insert(workouts)
      .values({ id: 'w1', userId: USER, startedAt: now, endedAt: now, updatedAt: now })
      .run();
    db.insert(workoutExercises)
      .values({ id: 'we1', workoutId: 'w1', exerciseId: SQUAT, position: 0, updatedAt: now })
      .run();
  });

  async function renderEditor(onSave: (draft: unknown) => ReturnType<typeof ok<string>>, routine: RoutineView | null = null) {
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <RoutineEditorScreen
            routine={routine}
            db={db}
            userId={USER}
            exerciseDetails={(ids) => getExerciseDetails(db, ids)}
            onSave={onSave}
            onClose={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

  }

  test('Given a new routine, then search, recent section and filters are on the screen without an extra tap', async () => {
    await renderEditor(() => ok('r-new'));

    expect(screen.getByPlaceholderText('Søk etter øvelse')).toBeTruthy();
    expect(screen.getByText('Nylig brukt')).toBeTruthy();
    expect(screen.getByText('Muskel')).toBeTruthy();
    expect(screen.getByText('Utstyr')).toBeTruthy();
    expect(screen.queryByTestId('routine-add-exercises')).toBeNull();
  });

  test('Given a new routine, when tapping exercises, then they are added in order and name, exercises and save stay together', async () => {
    const onSave = jest.fn(() => ok('r-new'));
    await renderEditor(onSave);

    await fireEvent.changeText(screen.getByPlaceholderText('Navn, f.eks. Push'), 'Helkropp');
    await fireEvent.press(screen.getByTestId(`exercise-row-${SQUAT}`));
    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH}`));

    expect(screen.getByLabelText('Fjern Squat (Barbell)')).toBeTruthy();
    expect(screen.getByLabelText('Fjern Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByPlaceholderText('Søk etter øvelse')).toBeTruthy();

    await fireEvent.press(screen.getByText('Lagre'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Helkropp',
        exercises: [
          expect.objectContaining({ exerciseId: SQUAT, targetSets: 3 }),
          expect.objectContaining({ exerciseId: BENCH, targetSets: 3 }),
        ],
      }),
    );
  });

  test('Given the keyboard is open on a new routine, then the filters give room to the results and chosen exercises stay', async () => {
    const listeners = new Map<string, () => void>();
    const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
      listeners.set(event, listener as () => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
    await renderEditor(() => ok('r-new'));
    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH}`));

    await act(async () => listeners.get('keyboardDidShow')!());

    expect(screen.queryByText('Muskel')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ny øvelse' })).toBeTruthy();
    expect(screen.getByLabelText('Fjern Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByText('Lagre')).toBeTruthy();
    spy.mockRestore();
  });

  test('Given a chosen exercise in a new routine, when tapping it again, then it is removed', async () => {
    await renderEditor(() => ok('r-new'));

    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH}`));
    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH}`));

    expect(screen.queryByLabelText('Fjern Bench Press (Barbell)')).toBeNull();
  });

  test('Given an exercise is missing in a new routine, when creating it from the picker, then it is added and shown in the list (#26)', async () => {
    await renderEditor(() => ok('r-new'));

    await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    await fireEvent.changeText(screen.getByPlaceholderText('Navn på øvelsen'), 'Belt Squat');
    await fireEvent.press(screen.getByText('Opprett'));

    const created = db.select().from(exercises).all().find((e) => e.name === 'Belt Squat')!;
    expect(created.ownerId).toBe(USER);
    expect(screen.getByLabelText('Fjern Belt Squat')).toBeTruthy();
    expect(screen.getByTestId(`exercise-row-${created.id}`)).toBeTruthy();
    expect(screen.queryByText('Opprett')).toBeNull();
  });

  test('Given an existing routine, then the picker opens from the button as before', async () => {
    await renderEditor(() => ok('r1'), { id: 'r1', name: 'Push', exercises: [] } as unknown as RoutineView);

    expect(screen.queryByPlaceholderText('Søk etter øvelse')).toBeNull();
    await fireEvent.press(screen.getByTestId('routine-add-exercises'));
    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH}`));
    await fireEvent.press(screen.getByText('Legg til 1 øvelse'));

    expect(screen.getByLabelText('Fjern Bench Press (Barbell)')).toBeTruthy();
  });
});
