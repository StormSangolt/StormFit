import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { type ComponentProps, createRef } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { sets as setsTable } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ConfirmDialogHost } from '@/lib/ui';
import type { GuardedCancel } from '@/lib/useLeaveGuard';
import { seedExerciseLibrary } from '@/modules/exercises';
import { readOutbox } from '@/modules/sync';
import {
  addDraftExercises,
  addDraftSet,
  changeDraftSet,
  draftFromView,
  finishWorkout,
  getExerciseInfos,
  getWorkoutView,
  moveExercise,
  removeDraftExercise,
  removeDraftSet,
  type RepositoryDeps,
  saveWorkoutEdits,
  startWorkoutFromPlan,
  summarizeWorkout,
  updateSet,
  WORKOUT_ERRORS,
  WorkoutEditScreen,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES, TEST_SQUAT_ID } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const SQUAT = TEST_SQUAT_ID;
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const T1 = new Date('2026-12-10T18:00:00.000Z');
const T2 = new Date('2026-12-11T09:00:00.000Z');
const library = TEST_EXERCISES;
/** A weight and reps exercise that is not in the saved workout. */
const THIRD = library.find((e) => e.type === 'weight_reps' && e.uuid !== SQUAT && e.uuid !== BENCH)!.uuid;

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('#23 edit a saved workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  let workoutId: string;
  let squat: string;

  beforeEach(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, library);
    squat = SQUAT;
    clock = T0;
    let n = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    // A saved workout with squat 100 × 5 (two sets) and bench 60 × 10.
    const started = startWorkoutFromPlan(deps, USER, {
      routineId: null,
      exercises: [
        { exerciseId: squat, sets: 2 },
        { exerciseId: BENCH, sets: 1 },
      ],
    });
    if (!started.ok) throw new Error(started.code);
    workoutId = started.value;
    const view = getWorkoutView(db, workoutId)!;
    for (const s of view.exercises[0]!.sets) updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true);
    updateSet(deps, view.exercises[1]!.sets[0]!.id, { weightKg: 60, reps: 10 }, true);
    clock = T1;
    finishWorkout(deps, USER, workoutId);
    clock = T2;
  });

  const view = () => getWorkoutView(db, workoutId)!;
  const queuedAfter = (date: Date) => readOutbox(db).filter((r) => r.createdAt.getTime() >= date.getTime());

  it('Given a saved workout with squat 100 × 5, when I open it, change to 105 × 5 and save, then the list shows the new weight and volume, and the outbox has the update', async () => {
    const onClose = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={view()}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={(draft) => saveWorkoutEdits(deps, USER, draft)}
          onClose={onClose}
        />
      </I18nextProvider>,
    );

    // Typed but not yet committed: «Lagre» commits it.
    await fireEvent.changeText(screen.getAllByDisplayValue('100')[0]!, '105');
    await fireEvent.press(screen.getByText('Lagre'));

    expect(onClose).toHaveBeenCalled();
    const saved = view();
    expect(saved.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([105, 100]);
    expect(summarizeWorkout(saved, saved.endedAt!).volumeKg).toBe(105 * 5 + 100 * 5 + 60 * 10);
    // The set's queued upsert now carries 105 (a waiting upsert of the same row is updated in place).
    const queued = readOutbox(db).filter((r) => r.entityId === saved.exercises[0]!.sets[0]!.id);
    expect(queued.map((r) => r.op)).toEqual(['upsert']);
    expect(JSON.parse(queued[0]!.payload)).toMatchObject({ weight_kg: 105, reps: 5 });
    expect(queuedAfter(T2)).toHaveLength(0);
  });

  it('Given a saved workout, when I remove a set and an exercise and save, then they are deleted here and the deletes are queued', () => {
    const before = view();
    let draft = draftFromView(before);
    draft = removeDraftSet(draft, before.exercises[0]!.sets[1]!.id);
    draft = removeDraftExercise(draft, before.exercises[1]!.id);

    expect(saveWorkoutEdits(deps, USER, draft).ok).toBe(true);

    const after = view();
    expect(after.exercises.map((e) => e.exerciseId)).toEqual([squat]);
    expect(after.exercises[0]!.sets).toHaveLength(1);
    expect(queuedAfter(T2).map((r) => [r.entity, r.op])).toEqual([
      ['workouts.workout_exercises', 'delete'],
      ['workouts.sets', 'delete'],
    ]);
  });

  it('Given a set that a sync adds while the editor is open, when I save, then that set is kept', () => {
    const before = view();
    const draft = removeDraftSet(draftFromView(before), before.exercises[0]!.sets[1]!.id);
    // A pull writes a third squat set from another phone after the editor opened.
    const first = db.select().from(setsTable).all().find((r) => r.id === before.exercises[0]!.sets[0]!.id)!;
    const pulledId = '00000000-0000-4000-8000-0000000000aa';
    db.insert(setsTable).values({ ...first, id: pulledId, position: 2 }).run();

    expect(saveWorkoutEdits(deps, USER, draft).ok).toBe(true);

    const ids = view().exercises[0]!.sets.map((s) => s.id);
    expect(ids).toContain(pulledId);
    expect(ids).not.toContain(before.exercises[0]!.sets[1]!.id);
    expect(queuedAfter(T2).filter((r) => r.entityId === pulledId)).toHaveLength(0);
  });

  const renderEditor = (onSave: jest.Mock, onClose: jest.Mock, guard: Partial<ComponentProps<typeof WorkoutEditScreen>> = {}) =>
    render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={view()}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={onSave}
          onClose={onClose}
          {...guard}
        />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );

  it('Given a weight typed in a field without leaving it, when I tap «Avbryt», then I am asked before it is thrown away', async () => {
    const onClose = jest.fn();
    await renderEditor(jest.fn(), onClose);
    await fireEvent.changeText(screen.getAllByDisplayValue('100')[0]!, '105');
    await fireEvent.press(screen.getByText('Avbryt'));
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Forkaste endringene?');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Given a weight typed on an iPhone, when I swipe back, then I am asked, and the swipe is carried out only after I confirm (#301)', async () => {
    const onClose = jest.fn();
    const onUnsavedChange = jest.fn();
    const cancelRef = createRef<GuardedCancel | null>();
    await renderEditor(jest.fn(), onClose, { onUnsavedChange, cancelRef });
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
    await fireEvent.changeText(screen.getAllByDisplayValue('100')[0]!, '105');
    expect(onUnsavedChange).toHaveBeenLastCalledWith(true);

    const swipe = jest.fn();
    await act(async () => cancelRef.current!(swipe));
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Forkaste endringene?');
    expect(swipe).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    });
    expect(swipe).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Given nothing changed, when I tap «Avbryt», then the editor closes without asking', async () => {
    const onClose = jest.fn();
    await renderEditor(jest.fn(), onClose);
    await fireEvent.press(screen.getByText('Avbryt'));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Given an invalid weight typed in a field, when I tap «Lagre», then I am told to fix it and nothing is saved', async () => {
    const onSave = jest.fn();
    const onClose = jest.fn();
    await renderEditor(onSave, onClose);
    await fireEvent.changeText(screen.getAllByDisplayValue('100')[0]!, '10000');
    await fireEvent.press(screen.getByText('Lagre'));
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Rett opp verdiene');
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    });
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Given the editor, when I tap «Lagre» twice, then it saves once', async () => {
    const onSave = jest.fn(() => ({ ok: true as const, value: undefined }));
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={view()}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={onSave}
          onClose={() => {}}
        />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByText('Lagre'));
    await fireEvent.press(screen.getByText('Lagre'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Given every exercise removed in the editor, when I look at «Lagre», then it is greyed out and does nothing', async () => {
    const onSave = jest.fn(() => ({ ok: true as const, value: undefined }));
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={view()}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={onSave}
          onClose={() => {}}
        />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getAllByLabelText(/Fjern/)[1]!);
    await fireEvent.press(screen.getAllByLabelText(/Fjern/)[0]!);
    expect(screen.getByRole('button', { name: 'Lagre' })).toBeDisabled();
    await fireEvent.press(screen.getByText('Lagre'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Given an exercise removed in the editor, when I open the picker, then it gets the exercises the draft has', async () => {
    const onAddExercises = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={view()}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={onAddExercises}
          onSave={() => ({ ok: true as const, value: undefined })}
          onClose={() => {}}
        />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getAllByLabelText(/Fjern/)[1]!);
    await fireEvent.press(screen.getByText(i18n.t('workout:active.addExercises')));
    expect(onAddExercises).toHaveBeenCalledWith([squat]);
  });

  it('Given a saved workout, when I add an exercise with a set and a set to squat, then they are saved as done sets', () => {
    let draft = draftFromView(view());
    draft = addDraftSet(draft, draft.exercises[0]!.id, deps.newId(), clock);
    draft = addDraftExercises(draft, getExerciseInfos(db, [THIRD]), deps.newId);
    const added = draft.exercises[2]!;
    draft = changeDraftSet(draft, added.sets[0]!.id, { weightKg: 70, reps: 8 }, true, clock);

    expect(saveWorkoutEdits(deps, USER, draft).ok).toBe(true);

    const after = view();
    expect(after.exercises).toHaveLength(3);
    expect(after.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([100, 100, 100]);
    expect(after.exercises[2]!.sets[0]).toMatchObject({ weightKg: 70, reps: 8, completedAt: T1 });
  });

  it('Given bench in the saved workout, when I add bench again while editing, then the draft is unchanged (#146)', () => {
    const draft = draftFromView(view());
    expect(addDraftExercises(draft, getExerciseInfos(db, [BENCH]), deps.newId)).toBe(draft);
  });

  it('Given an added set left empty or unticked, when I save, then it is left out like when finishing', () => {
    let draft = draftFromView(view());
    draft = addDraftExercises(draft, getExerciseInfos(db, [THIRD]), deps.newId);
    draft = changeDraftSet(draft, draft.exercises[0]!.sets[0]!.id, {}, false, clock);

    expect(saveWorkoutEdits(deps, USER, draft).ok).toBe(true);
    const after = view();
    expect(after.exercises).toHaveLength(2);
    expect(after.exercises[0]!.sets).toHaveLength(1);
  });

  it('Given every set removed or unticked, when I save, then nothing is written', () => {
    let draft = draftFromView(view());
    for (const e of draft.exercises) for (const s of e.sets) draft = changeDraftSet(draft, s.id, {}, false, clock);
    const queued = readOutbox(db).length;

    expect(saveWorkoutEdits(deps, USER, draft)).toEqual({ ok: false, code: WORKOUT_ERRORS.noCompletedSets.code });
    expect(view().exercises).toHaveLength(2);
    expect(readOutbox(db)).toHaveLength(queued);
  });

  it("Given another user's workout or an active one, when it is saved as an edit, then nothing is written", () => {
    const draft = draftFromView(view());
    expect(saveWorkoutEdits(deps, OTHER, draft)).toEqual({ ok: false, code: WORKOUT_ERRORS.notSaved.code });

    const active = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!active.ok) throw new Error(active.code);
    expect(saveWorkoutEdits(deps, USER, draftFromView(getWorkoutView(db, active.value)!)).ok).toBe(false);
  });

  it('Given a saved workout, when another call moves an exercise in it, then it is refused and nothing is queued', () => {
    const queued = readOutbox(db).length;
    expect(moveExercise(deps, USER, view().exercises[1]!.id, 0).ok).toBe(false);
    expect(readOutbox(db)).toHaveLength(queued);
  });

  it('Given a saved workout with one ticked set, when I clear its reps without leaving the field and tap «Lagre», then onSave is not called', async () => {
    const started = startWorkoutFromPlan(deps, USER, {
      routineId: null,
      exercises: [{ exerciseId: squat, sets: 1 }],
    });
    if (!started.ok) throw new Error(started.code);
    const singleId = started.value;
    updateSet(deps, getWorkoutView(db, singleId)!.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, USER, singleId);

    const onSave = jest.fn();
    const onClose = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutEditScreen
          workout={getWorkoutView(db, singleId)!}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={onSave}
          onClose={onClose}
        />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByDisplayValue('5'), '');
    await fireEvent.press(screen.getByText('Lagre'));

    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
