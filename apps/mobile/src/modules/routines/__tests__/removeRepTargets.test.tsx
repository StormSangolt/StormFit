import { render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, routineExercises, routines } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { getRoutine, RoutineEditorScreen, RoutinePreviewScreen, startRoutine } from '@/modules/routines';
import { getWorkoutView, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const NO_ARTWORK = { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null };
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const ROUTINE_ID = '00000000-0000-4000-8000-000000000501';
const ROUTINE_EX_ID = '00000000-0000-4000-8000-000000000502';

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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('Remove rep targets from routines and workout cards (#222)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    const now = new Date('2026-12-12T12:00:00.000Z');
    deps = { db, now: () => now, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  test('Given the routine editor with an exercise, when rendered, then only set controls exist and no rep target inputs are shown', async () => {
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <RoutineEditorScreen
            routine={{
              id: ROUTINE_ID,
              name: 'Push',
              templateDayId: null,
              exercises: [
                {
                  id: ROUTINE_EX_ID,
                  exerciseId: BENCH,
                  name: 'Bench Press (Barbell)',
                  type: 'weight_reps',
                  artwork: NO_ARTWORK,
                  position: 0,
                  targetSets: 3,
                },
              ],
            }}
            db={db}
            exerciseDetails={() => new Map([[BENCH, { name: 'Bench Press (Barbell)', artwork: NO_ARTWORK }]])}
            onSave={() => ({ ok: true, value: ROUTINE_ID })}
            onClose={() => undefined}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByText('3 sett')).toBeTruthy();
    expect(screen.getByLabelText('Færre sett')).toBeTruthy();
    expect(screen.getByLabelText('Flere sett')).toBeTruthy();
    expect(screen.queryByPlaceholderText('fra')).toBeNull();
    expect(screen.queryByPlaceholderText('til')).toBeNull();
    expect(screen.queryByText('reps')).toBeNull();
  });

  test('Given an older routine with legacy target_reps_min/max in SQLite, when previewing and starting it, then it starts cleanly with the expected sets and without rep targets', async () => {
    const now = new Date('2026-12-12T12:00:00.000Z');
    db.insert(routines).values({ id: ROUTINE_ID, ownerId: USER, name: 'Gammel rutine', createdAt: now, updatedAt: now }).run();
    db.insert(routineExercises)
      .values({
        id: ROUTINE_EX_ID,
        routineId: ROUTINE_ID,
        exerciseId: BENCH,
        position: 0,
        targetSets: 4,
        targetRepsMin: 6,
        targetRepsMax: 8,
        updatedAt: now,
      })
      .run();

    const routine = getRoutine(db, USER, ROUTINE_ID)!;
    expect(routine.exercises).toHaveLength(1);
    expect(routine.exercises[0]!.targetSets).toBe(4);

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <RoutinePreviewScreen
            routine={routine}
            onStart={() => undefined}
            onEdit={() => undefined}
            onClose={() => undefined}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    expect(screen.getByText('4 sett')).toBeTruthy();
    expect(screen.queryByText(/6–8/)).toBeNull();

    const started = startRoutine(deps, USER, ROUTINE_ID);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const workout = getWorkoutView(db, started.value)!;
    expect(workout.exercises).toHaveLength(1);
    expect(workout.exercises[0]!.sets).toHaveLength(4);
  });
});
