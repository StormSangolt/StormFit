import { fireEvent, render, screen } from '@testing-library/react-native';
import { eq } from 'drizzle-orm';
import { createInstance } from 'i18next';
import type { ReactElement } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { importedWorkoutId } from '@/lib/importedIds';
import { seedExerciseLibrary } from '@/modules/exercises';
import { adoptLocalUser, pushOutbox, readOutbox, readPendingPublishes } from '@/modules/sync';
import {
  draftFromView,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  saveWorkout,
  saveWorkoutEdits,
  setWorkoutVisibility,
  startWorkoutFromPlan,
  updateSet,
  WorkoutEditScreen,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud, type FakeCloud } from '@/test/fakeCloud';

import { changeDraftNotes, changeDraftSet, changeDraftVisibility, type EditDraft } from '../editDraft';
import { FinishSummarySheet } from '../FinishSummarySheet';

const USER = '00000000-0000-4000-8000-000000000001';
const OFFLINE_USER = '00000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const T1 = new Date('2026-12-10T18:00:00.000Z');

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('#12 who can see a workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  let cloud: FakeCloud;

  beforeEach(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, TEST_EXERCISES);
    clock = T0;
    let n = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    cloud = createFakeCloud();
  });

  const view = (id: string) => getWorkoutView(db, id)!;
  const visibilityOf = (id: string) => db.select().from(workouts).where(eq(workouts.id, id)).get()!.visibility;
  const sync = () => pushOutbox(db, cloud.remoteFor(USER), () => clock, USER);
  const edit = (id: string, change: (draft: EditDraft) => EditDraft) => {
    expect(saveWorkoutEdits(deps, USER, change(draftFromView(view(id)))).ok).toBe(true);
  };
  const heavier = (draft: EditDraft) =>
    changeDraftSet(draft, draft.exercises[0]!.sets[0]!.id, { weightKg: 105 }, undefined, clock);

  /** An active workout with one ticked bench set, 100 × 5. */
  function activeWorkout(): string {
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: TEST_BENCH_ID, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    updateSet(deps, view(started.value).exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    clock = T1;
    return started.value;
  }
  function finishedWorkout(): string {
    const id = activeWorkout();
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }
  /** A workout as the Hevy import stores it: private, and never queued for publishing. */
  function importedWorkout(userId: string): string {
    const id = importedWorkoutId(userId, '10 Dec 2026, 17:00');
    saveWorkout(deps, {
      id,
      userId,
      routineId: null,
      startedAt: T0,
      endedAt: T1,
      notes: null,
      visibility: 'private',
      exercises: [
        {
          id: deps.newId(),
          exerciseId: TEST_BENCH_ID,
          position: 0,
          notes: null,
          sets: [{ id: deps.newId(), position: 0, setKind: 'normal', weightKg: 100, reps: 5, durationS: null, distanceM: null, completedAt: T1 }],
        },
      ],
    });
    return id;
  }

  const show = (ui: ReactElement) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);
  const isChosen = (name: string) => screen.getByRole('radio', { name }).props.accessibilityState.selected;

  describe('the choice', () => {
    it('Given the finish summary, when I choose «Bare meg» and finish, then the workout is private here and in the queue', async () => {
      const id = activeWorkout();
      await show(
        <FinishSummarySheet workout={view(id)} onBack={jest.fn()} onSave={(details) => finishWorkout(deps, USER, id, details)} />,
      );
      expect(isChosen('Følgere')).toBe(true);

      await fireEvent.press(screen.getByText('Bare meg'));
      expect(isChosen('Bare meg')).toBe(true);
      await fireEvent.press(screen.getByText('Fullfør'));

      expect(visibilityOf(id)).toBe('private');
      const queued = readOutbox(db).find((r) => r.entityId === id)!;
      expect(JSON.parse(queued.payload)).toMatchObject({ visibility: 'private' });
    });

    it('Given the finish summary, when I finish without choosing, then followers can see the workout', async () => {
      const id = activeWorkout();
      await show(
        <FinishSummarySheet workout={view(id)} onBack={jest.fn()} onSave={(details) => finishWorkout(deps, USER, id, details)} />,
      );
      await fireEvent.press(screen.getByText('Fullfør'));
      expect(visibilityOf(id)).toBe('followers');
    });

    it('Given «Bare meg» is chosen, when I leave the summary and open it again, then it is still «Bare meg»', async () => {
      const id = activeWorkout();
      const summary = () => (
        <FinishSummarySheet
          workout={view(id)}
          onBack={jest.fn()}
          onSave={(details) => finishWorkout(deps, USER, id, details)}
          onChangeVisibility={(visibility) => setWorkoutVisibility(deps, USER, id, visibility)}
        />
      );
      const first = await show(summary());
      await fireEvent.press(screen.getByText('Bare meg'));
      await first.unmount();

      await show(summary());
      expect(isChosen('Bare meg')).toBe(true);
      await fireEvent.press(screen.getByText('Fullfør'));
      expect(visibilityOf(id)).toBe('private');
      // Only an active workout can be changed this way; a saved one is changed by editing it.
      expect(setWorkoutVisibility(deps, USER, id, 'followers').ok).toBe(false);
    });

    it('Given a saved workout, when I edit it to «Bare meg» and save, then it is private', async () => {
      const id = finishedWorkout();
      await show(
        <WorkoutEditScreen
          workout={view(id)}
          newId={deps.newId}
          now={deps.now}
          takePicked={() => []}
          onAddExercises={() => {}}
          onSave={(draft) => saveWorkoutEdits(deps, USER, draft)}
          onClose={() => {}}
        />,
      );
      expect(isChosen('Følgere')).toBe(true);
      await fireEvent.press(screen.getByText('Bare meg'));
      await fireEvent.press(screen.getByText('Lagre'));
      expect(visibilityOf(id)).toBe('private');
    });

    it('Given a sync makes the workout private while the editor is open, when I save another change, then it stays private', () => {
      const id = finishedWorkout();
      const draft = heavier(draftFromView(view(id)));
      db.update(workouts).set({ visibility: 'private' }).where(eq(workouts.id, id)).run();
      expect(saveWorkoutEdits(deps, USER, draft).ok).toBe(true);
      expect(visibilityOf(id)).toBe('private');
    });
  });

  describe('publishing a changed workout again', () => {
    it('Given a published workout, when it is made private without network, then it is published again as private at the next sync', async () => {
      const id = finishedWorkout();
      await sync();
      cloud.setOffline(true);
      edit(id, (d) => changeDraftVisibility(d, 'private'));
      expect((await sync()).offline).toBe(true);
      expect(readPendingPublishes(db)).toEqual([id]);

      cloud.setOffline(false);
      await sync();
      expect(cloud.publishedWorkouts.map((p) => p.visibility)).toEqual(['followers', 'private']);
      expect(readPendingPublishes(db)).toEqual([]);
    });

    it('Given a published workout, when a set is changed, then it is published once more, and not again at later syncs', async () => {
      const id = finishedWorkout();
      await sync();
      edit(id, heavier);
      await sync();
      await sync();
      expect(cloud.publishedWorkouts).toHaveLength(2);
    });

    it('Given a published workout, when the editor is saved without changes, then nothing is queued', async () => {
      const id = finishedWorkout();
      await sync();
      edit(id, (d) => d);
      expect(readOutbox(db)).toEqual([]);
      expect(readPendingPublishes(db)).toEqual([]);
    });

    it('Given an edit is saved while the publish call is on its way, when the next sync runs, then that edit is published too', async () => {
      const id = finishedWorkout();
      await sync();
      edit(id, heavier);
      cloud.whilePublishing(() => edit(id, (d) => changeDraftVisibility(d, 'private')));
      await sync();
      expect(readPendingPublishes(db)).toEqual([id]);

      await sync();
      expect(cloud.publishedWorkouts.map((p) => p.visibility)).toEqual(['followers', 'followers', 'private']);
      expect(readPendingPublishes(db)).toEqual([]);
    });
  });

  describe('workouts imported from Hevy', () => {
    it('Given an imported workout, when it is edited, then it is not published; when it is shared, then it is', async () => {
      const id = importedWorkout(USER);
      edit(id, heavier);
      edit(id, (d) => changeDraftNotes(d, d.exercises[0]!.id, 'Tungt'));
      await sync();
      expect(cloud.publishCalls).toEqual([]);

      edit(id, (d) => changeDraftVisibility(d, 'followers'));
      await sync();
      expect(cloud.publishedWorkouts).toEqual([expect.objectContaining({ workoutId: id, visibility: 'followers' })]);
    });

    it('Given an imported workout shared in offline mode, when I sign in and it gets the id of the account, then it is still published', async () => {
      const offlineId = importedWorkout(OFFLINE_USER);
      const draft = changeDraftVisibility(draftFromView(view(offlineId)), 'followers');
      expect(saveWorkoutEdits(deps, OFFLINE_USER, draft).ok).toBe(true);

      adoptLocalUser(db, OFFLINE_USER, USER);
      await sync();

      const id = db.select().from(workouts).get()!.id;
      expect(id).not.toBe(offlineId);
      expect(cloud.publishedWorkouts.map((p) => p.workoutId)).toEqual([id]);
    });
  });
});
