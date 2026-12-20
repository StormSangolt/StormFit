import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, workoutExercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { getExerciseDetails, RoutineEditorScreen } from '@/modules/routines';
import { createTestDb } from '@/test/createTestDb';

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

  test('Given a new routine editor, when opening the exercise picker, then search, recent section, filters and multi-select work together and add all selected exercises', async () => {
    const onSave = jest.fn(() => ok('r-new'));
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <RoutineEditorScreen
            routine={null}
            db={db}
            userId={USER}
            exerciseDetails={(ids) => getExerciseDetails(db, ids)}
            onSave={onSave}
            onClose={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('Navn, f.eks. Push'), 'Helkropp');
    await fireEvent.press(screen.getByTestId('routine-add-exercises'));

    // Picker shows search, recent section, and muscle/equipment filter chips.
    expect(screen.getByPlaceholderText('Søk etter øvelse')).toBeTruthy();
    expect(screen.getByText('Nylig brukt')).toBeTruthy();
    expect(screen.getByText('Alle muskler')).toBeTruthy();
    expect(screen.getByText('Alt utstyr')).toBeTruthy();

    // Select multiple exercises at once.
    await fireEvent.press(screen.getAllByText('Squat (Barbell)')[0]!);
    await fireEvent.press(screen.getAllByText('Bench Press (Barbell)')[0]!);
    await fireEvent.press(screen.getByText('Legg til 2 øvelser'));

    // Both exercises appear in the editor and save cleanly.
    expect(screen.getByText('Squat (Barbell)')).toBeTruthy();
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();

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
});
