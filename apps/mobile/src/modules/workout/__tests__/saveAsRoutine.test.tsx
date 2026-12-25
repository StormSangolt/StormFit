import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { fail, ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { deleteRoutine, getExerciseDetails, listRoutines, ROUTINE_ERRORS, routineDraftFromWorkout, RoutineEditorScreen, saveRoutine } from '@/modules/routines';
import { createWorkoutRoutineSaver, saveWorkoutAsRoutine } from '@/wiring/saveWorkoutAsRoutine';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  updateSet,
  WorkoutDetailScreen,
  type RepositoryDeps,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

import { FinishSummarySheet } from '../FinishSummarySheet';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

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

describe('save a workout as a routine from the app screens (#95)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let saved: WorkoutView;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();

    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT, BENCH]);
    const first = getWorkoutView(db, id)!;
    addSet(deps, first.exercises[0]!.id);
    addSet(deps, first.exercises[0]!.id);
    addSet(deps, first.exercises[1]!.id);
    const full = getWorkoutView(db, id)!;
    full.exercises[0]!.sets.forEach((s) => updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true));
    full.exercises[1]!.sets.forEach((s) => updateSet(deps, s.id, { weightKg: 80, reps: 8 }, true));
    finishWorkout(deps, USER, id, { title: 'Push' });
    saved = getWorkoutView(db, id)!;
  });

  it('Given a workout in history, when I tap «Lagre som rutine», then it opens a routine from that workout', async () => {
    const onSaveAsRoutine = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen
          workout={saved}
          onBack={jest.fn()}
          onDelete={jest.fn()}
          onSaveAsRoutine={onSaveAsRoutine}
        />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Lagre som rutine' }));

    expect(onSaveAsRoutine).toHaveBeenCalledWith(saved.id);
  });

  it('Given the finish summary, when I choose «Lagre som rutine», name it and save, then I stay on the summary, see it saved offline and can finish from there (#292)', async () => {
    const active = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, active, [SQUAT, BENCH]);
    const first = getWorkoutView(db, active)!;
    addSet(deps, first.exercises[0]!.id);
    const ready = getWorkoutView(db, active)!;
    ready.exercises[0]!.sets.forEach((s) => updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true));
    updateSet(deps, ready.exercises[1]!.sets[0]!.id, { weightKg: 80, reps: 8 }, true);
    const workout = getWorkoutView(db, active)!;
    const onSave = jest.fn();

    await render(
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet
          workout={workout}
          onBack={jest.fn()}
          onSave={onSave}
          onSaveAsRoutine={(current, name) => saveWorkoutAsRoutine(deps, USER, current, name)}
        />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('F.eks. Tung beindag'), 'Bein');
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre som rutine' }));

    const nameInput = screen.getByTestId('save-routine-name-input');
    expect(nameInput.props.value).toBe('Bein');
    await fireEvent.changeText(nameInput, 'Bein A');
    await fireEvent.press(screen.getByTestId('save-routine-submit'));

    // Still on the finish summary, seeing confirmation, and saved locally to SQLite (works offline).
    expect(screen.getByTestId('finish-summary')).toBeTruthy();
    expect(screen.getByTestId('save-routine-saved')).toBeTruthy();
    expect(screen.getByText('✓ Lagret som rutine: Bein A')).toBeTruthy();
    const routines = listRoutines(db, USER);
    expect(routines).toHaveLength(1);
    expect(routines[0]!.name).toBe('Bein A');
    expect(routines[0]!.exercises.map((e) => ({ id: e.exerciseId, sets: e.targetSets }))).toEqual([
      { id: SQUAT, sets: 2 },
      { id: BENCH, sets: 1 },
    ]);

    // Can finish right from the same summary sheet without leaving.
    await fireEvent.press(screen.getByRole('button', { name: 'Fullfør' }));
    expect(onSave).toHaveBeenCalledWith({ title: 'Bein', notes: '', visibility: 'followers' });
  });

  it('Given a workout saved as a routine from the finish summary, when I close and reopen the summary (also after the app was killed) and save again, then only one routine is saved (#292)', async () => {
    const active = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, active, [SQUAT]);
    const exercise = getWorkoutView(db, active)!.exercises[0]!;
    updateSet(deps, exercise.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    const workout = getWorkoutView(db, active)!;
    const kv = memoryStore();
    let saver = createWorkoutRoutineSaver(kv);
    const sheet = () => (
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet
          workout={workout}
          onBack={jest.fn()}
          onSave={jest.fn()}
          onSaveAsRoutine={(current, name) => saver.save(deps, USER, current, name)}
          savedRoutineName={saver.savedName(deps, USER, workout.id)}
        />
      </I18nextProvider>
    );

    const first = await render(sheet());
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre som rutine' }));
    await fireEvent.changeText(screen.getByTestId('save-routine-name-input'), 'Bein A');
    await fireEvent.press(screen.getByTestId('save-routine-submit'));
    await first.unmount();

    // App killed and restarted: a new saver over the same persisted store.
    saver = createWorkoutRoutineSaver(kv);

    // Reopened sheet: shows it was saved instead of offering to save again.
    await render(sheet());
    expect(screen.getByText('✓ Lagret som rutine: Bein A')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lagre som rutine' })).toBeNull();

    // Even a second save call for the same workout writes nothing new.
    expect(saver.save(deps, USER, workout, 'Bein B').ok).toBe(true);
    expect(listRoutines(db, USER).map((r) => r.name)).toEqual(['Bein A']);

    // Deleting the account forgets the name kept outside the database (#28).
    const beforeForget = kv.getItemSync(`routineFromWorkout.${workout.id}`)!;
    saver.forget([workout.id]);
    expect(kv.getItemSync(`routineFromWorkout.${workout.id}`)).toBe('');
    expect(saver.savedName(deps, USER, workout.id)).toBeNull();
    kv.setItemSync(`routineFromWorkout.${workout.id}`, beforeForget);

    // Deleting that routine lets the workout be saved again.
    deleteRoutine(deps, USER, listRoutines(db, USER)[0]!.id);
    expect(saver.savedName(deps, USER, workout.id)).toBeNull();
    expect(saver.save(deps, USER, workout, 'Bein B').ok).toBe(true);
    expect(listRoutines(db, USER).map((r) => r.name)).toEqual(['Bein B']);
  });

  it('Given a routine «Push», when I save the workout or a new routine under that name, then the message is by the name field and nothing is saved (#74)', async () => {
    expect(saveWorkoutAsRoutine(deps, USER, saved, 'Push').ok).toBe(true);
    const message = 'Du har allerede en rutine som heter push.';

    const sheet = await render(
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet
          workout={saved}
          onBack={jest.fn()}
          onSave={jest.fn()}
          onSaveAsRoutine={(current, name) => saveWorkoutAsRoutine(deps, USER, current, name)}
          routineNameTakenCode={ROUTINE_ERRORS.nameTaken.code}
        />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre som rutine' }));
    await fireEvent.changeText(screen.getByTestId('save-routine-name-input'), ' push ');
    await fireEvent.press(screen.getByTestId('save-routine-submit'));
    expect(screen.getByText(message)).toBeTruthy();
    await sheet.unmount();

    const onClose = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <RoutineEditorScreen
            routine={null}
            initialDraft={routineDraftFromWorkout(saved)}
            db={db}
            userId={USER}
            exerciseDetails={(ids) => getExerciseDetails(db, ids)}
            onSave={(draft) => saveRoutine(deps, USER, draft)}
            onClose={onClose}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    await fireEvent.changeText(screen.getByDisplayValue('Push'), ' push ');
    await fireEvent.press(screen.getByText('Lagre'));
    expect(screen.getByText(message)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(listRoutines(db, USER)).toHaveLength(1);
  });

  it('Given the inline save-as-routine form, when the name is empty or saving fails, then an error shows inline and the user stays on the summary', async () => {
    const active = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, active, [SQUAT]);
    const exercise = getWorkoutView(db, active)!.exercises[0]!;
    updateSet(deps, exercise.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    const workout = getWorkoutView(db, active)!;
    const onSaveAsRoutine = jest.fn(() => fail(ROUTINE_ERRORS.saveFailed));

    await render(
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet
          workout={workout}
          onBack={jest.fn()}
          onSave={jest.fn()}
          onSaveAsRoutine={onSaveAsRoutine}
        />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Lagre som rutine' }));
    await fireEvent.changeText(screen.getByTestId('save-routine-name-input'), '   ');
    await fireEvent.press(screen.getByTestId('save-routine-submit'));
    expect(screen.getByText('Gi rutinen et navn.')).toBeTruthy();
    expect(onSaveAsRoutine).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('save-routine-name-input'), 'Push');
    await fireEvent.press(screen.getByTestId('save-routine-submit'));
    expect(onSaveAsRoutine).toHaveBeenCalledWith(workout, 'Push');
    expect(screen.getByText(/SP-ROUTINE-005/)).toBeTruthy();
    expect(screen.getByTestId('finish-summary')).toBeTruthy();
  });

  it('Given a routine editor prefilled from the workout, then the suggested name, exercises and sets are shown, and the name can be changed before saving', async () => {
    const onSave = jest.fn(() => ok('r-new'));
    const store = createPreferencesStore(memoryStore());
    const draft = routineDraftFromWorkout(saved);

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <RoutineEditorScreen
            routine={null}
            initialDraft={draft}
            db={db}
            userId={USER}
            exerciseDetails={(ids) => getExerciseDetails(db, ids)}
            onSave={onSave}
            onClose={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByDisplayValue('Push')).toBeTruthy();
    expect(screen.getByText('Squat (Barbell)')).toBeTruthy();
    expect(screen.getByText('3 sett')).toBeTruthy();
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByText('2 sett')).toBeTruthy();

    await fireEvent.changeText(screen.getByDisplayValue('Push'), 'Push dag 2');
    await fireEvent.press(screen.getByText('Lagre'));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Push dag 2',
        exercises: [
          expect.objectContaining({ exerciseId: SQUAT, targetSets: 3 }),
          expect.objectContaining({ exerciseId: BENCH, targetSets: 2 }),
        ],
      }),
    );
  });
});
