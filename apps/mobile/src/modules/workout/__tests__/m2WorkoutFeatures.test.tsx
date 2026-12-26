import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { useState } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Alert } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { readOutbox } from '@/modules/sync';
import {
  ActiveWorkoutScreen,
  addExercisesToWorkout,
  addSet,
  createRestTimer,
  deleteSet,
  finishWorkout,
  getActiveWorkoutId,
  getWorkoutView,
  type RepositoryDeps,
  restoreSet,
  summarizeWorkout,
  updateExerciseNotes,
  updateSet,
  updateSetKind,
  WorkoutDetailScreen,
  WorkoutHistoryCard,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('M2 workout features (#150, #152, #33, #24)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let workoutId: string;
  let alert: jest.SpyInstance;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => alert.mockRestore());

  function LiveWorkout() {
    const [workout, setWorkout] = useState(() => getWorkoutView(db, workoutId)!);
    const refresh = () => setWorkout(getWorkoutView(db, workoutId)!);
    const timer = createRestTimer({ now: () => T0, alarm: { schedule: async () => null, cancel: async () => undefined } });
    return (
      <I18nextProvider i18n={i18n}>
        <ActiveWorkoutScreen
          workout={workout}
          previousSets={new Map()}
          restTimer={timer}
          restByExercise={{}}
          onSetRest={() => ({ ok: true, value: undefined })}
          onAddExercises={jest.fn()}
          onMinimize={jest.fn()}
          onChangeSet={(setId, values, completed) => {
            const res = updateSet(deps, setId, values, completed);
            refresh();
            return res;
          }}
          onChangeSetKind={(setId, kind) => {
            const res = updateSetKind(deps, setId, kind);
            refresh();
            return res;
          }}
          onChangeExerciseNotes={(weId, notes) => {
            const res = updateExerciseNotes(deps, USER, weId, notes);
            refresh();
            return res;
          }}
          onAddSet={(weId) => {
            addSet(deps, weId);
            refresh();
          }}
          onDeleteSet={(setId) => {
            const res = deleteSet(deps, setId);
            refresh();
            return res.ok ? res.value : null;
          }}
          onRestoreSet={(deleted) => {
            restoreSet(deps, deleted);
            refresh();
          }}
          onFinish={(details) => {
            const res = finishWorkout(deps, USER, workoutId, details);
            return res;
          }}
          onDiscard={jest.fn()}
          onMoveExercise={jest.fn()}
        />
      </I18nextProvider>
    );
  }

  test('Given warmup, drop, and failure sets (#150 + #152), warmup is excluded from live volume and working sets, while drop and failure are saved and synced', async () => {
    const weId = getWorkoutView(db, workoutId)!.exercises[0]!.id;
    addSet(deps, weId);
    addSet(deps, weId);

    const view = getWorkoutView(db, workoutId)!;
    const [s1, s2, s3] = view.exercises[0]!.sets;
    updateSet(deps, s1!.id, { weightKg: 40, reps: 10 }, true);
    updateSet(deps, s2!.id, { weightKg: 100, reps: 5 }, true);
    updateSet(deps, s3!.id, { weightKg: 80, reps: 6 }, true);

    await render(<LiveWorkout />);

    // Mark set 1 as warmup via the set-type picker UI.
    const kindButtons = screen.getAllByRole('button', { name: /Endre settype/ });
    await fireEvent.press(kindButtons[0]!);
    await fireEvent.press(within(screen.getByTestId('set-kind-picker')).getByText('Oppvarming'));

    // Mark set 2 as failure and set 3 as drop.
    updateSetKind(deps, s2!.id, 'failure');
    updateSetKind(deps, s3!.id, 'drop');

    const updated = getWorkoutView(db, workoutId)!;
    expect(updated.exercises[0]!.sets.map((s) => s.setKind)).toEqual(['warmup', 'failure', 'drop']);

    // Warmup (40*10=400) excluded; working volume = 100*5 + 80*6 = 980 kg, workingSets = 2.
    const summary = summarizeWorkout(updated, T0);
    expect(summary.volumeKg).toBe(980);
    expect(summary.workingSets).toBe(2);
    expect(summary.completedSets).toBe(3);

    // Outbox carries the new set kinds for sync.
    const queuedKinds = readOutbox(db)
      .filter((r) => r.entity === 'workouts.sets')
      .map((r) => (JSON.parse(r.payload) as { set_kind: string }).set_kind);
    expect(queuedKinds).toEqual(expect.arrayContaining(['warmup', 'failure', 'drop']));
  });

  test('Given an active workout (#33 + #24), when I add an exercise note, open summary, enter title and session note, and save, then they appear on the saved workout card; Back keeps workout active', async () => {
    const firstSet = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!;
    updateSet(deps, firstSet.id, { weightKg: 100, reps: 5 }, true);

    await render(<LiveWorkout />);

    // Live stats show 500 kg and 1 set (#152).
    expect(screen.getByTestId('active-live-stats')).toHaveTextContent('500 kg · 1 sett');

    // The empty note is opened from «⋯» (#378), then written inline (#33).
    expect(screen.queryByPlaceholderText('Legg til notat for øvelsen…')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Flere valg for/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Legg til notat' }));
    const noteInput = screen.getByPlaceholderText('Legg til notat for øvelsen…');
    await fireEvent.changeText(noteInput, 'Dyp og kontrollert');
    await fireEvent(noteInput, 'endEditing');
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.notes).toBe('Dyp og kontrollert');

    // Tap Fullfør -> summary opens, tapping Tilbake keeps workout active (#24).
    await fireEvent.press(screen.getByText('Fullfør'));
    const summarySheet = within(screen.getByTestId('finish-summary'));
    await fireEvent.press(summarySheet.getByText('Tilbake'));
    expect(screen.queryByTestId('finish-summary')).toBeNull();
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);

    // Open Fullfør again, enter title + session note, and tap Fullfør.
    await fireEvent.press(screen.getByText('Fullfør'));
    const summaryAgain = within(screen.getByTestId('finish-summary'));
    await fireEvent.changeText(summaryAgain.getByPlaceholderText('F.eks. Tung beindag'), 'Tung beindag');
    await fireEvent.changeText(summaryAgain.getByPlaceholderText('Hvordan gikk økten?'), 'Føltes bra!');
    await fireEvent.press(summaryAgain.getByText('Fullfør'));

    expect(getActiveWorkoutId(db, USER)).toBeNull();
    const saved = getWorkoutView(db, workoutId)!;
    expect(saved.title).toBe('Tung beindag');
    expect(saved.notes).toBe('Føltes bra!');
    expect(saved.exercises[0]!.notes).toBe('Dyp og kontrollert');

    // Saved history card displays title, session note, and exercise note, and opens detail on tap.
    const onOpen = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutHistoryCard workout={saved} onPress={onOpen} onDelete={jest.fn()} />
      </I18nextProvider>,
    );
    expect(screen.getByText('Tung beindag')).toBeTruthy();
    expect(screen.getByText('Føltes bra!')).toBeTruthy();
    expect(screen.getByText('Dyp og kontrollert')).toBeTruthy();
    await fireEvent.press(screen.getByText('Tung beindag'));
    expect(onOpen).toHaveBeenCalledWith(saved.id);

    // Detail screen shows the logged sets, volume, notes and title.
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen workout={saved} onBack={jest.fn()} onDelete={jest.fn()} />
      </I18nextProvider>,
    );
    expect(screen.getByText('100 kg × 5')).toBeTruthy();
    expect(screen.getByText('500 kg')).toBeTruthy();
  });
});
