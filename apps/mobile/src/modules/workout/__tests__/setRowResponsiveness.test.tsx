import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Platform } from 'react-native';

import { reuseUnchanged } from '@/db/useDbQuery';
import { defaultNS, resources } from '@/i18n/resources';
import { fail, ok } from '@/lib/result';
import {
  ActiveWorkoutScreen,
  createRestTimer,
  SetRow,
  WORKOUT_ERRORS,
  type WorkoutSet,
  type WorkoutView,
} from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'nb',
  fallbackLng: 'nb',
  defaultNS,
  resources,
  interpolation: { escapeValue: false },
});

const SET: WorkoutSet = {
  id: '00000000-0000-4000-8000-000000000101',
  position: 0,
  setKind: 'normal',
  weightKg: 80,
  reps: 8,
  durationS: null,
  distanceM: null,
  completedAt: null,
};

describe('SetRow responsiveness', () => {
  test('Given an unchanged set input, when focus leaves it, then no database write is triggered', async () => {
    const onChange = jest.fn(() => ok());
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={SET}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={onChange}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );

    const weightInput = screen.getByDisplayValue('80');
    await fireEvent(weightInput, 'endEditing');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Given a ready set, when I tick it, then the save runs and reverts if saving fails', async () => {
    const onChange = jest.fn(() => fail(WORKOUT_ERRORS.saveFailed));
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={SET}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={onChange}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByText('✓'));
    expect(onChange).toHaveBeenCalledWith({ weightKg: 80, reps: 8 }, true);
  });

  test('Given a duration field (e.g. Air Bike), when the user types letters like "h", then only digits and colons remain', async () => {
    const onChange = jest.fn(() => ok());
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={{ ...SET, weightKg: null, reps: null, durationS: null }}
          fields={['duration']}
          required={['duration']}
          previous={null}
          canDelete={false}
          onChange={onChange}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );

    const input = screen.getByPlaceholderText('Tid');
    await fireEvent.changeText(input, '12h:30a');
    expect(screen.getByDisplayValue('12:30')).toBeTruthy();
  });

  test('Given a rendered set row (#180), when its stored weight changes, then the row updates to show the new value', async () => {
    const view = await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={SET}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={jest.fn(() => ok())}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByDisplayValue('80')).toBeTruthy();

    await view.rerender(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={{ ...SET, weightKg: 95 }}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={jest.fn(() => ok())}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByDisplayValue('95')).toBeTruthy();
  });

  test('Given two exercises on ActiveWorkoutScreen (#180), when one set on exercise 1 changes via structural sharing, then exercise 2’s SetRow does not re-render', async () => {
    const t = new Date('2026-12-12T12:00:00.000Z');
    const makeWorkout = (set1Weight: number): WorkoutView => ({
      id: 'w1',
      userId: 'u1',
      routineId: null,
      title: null,
      startedAt: t,
      endedAt: null,
      notes: null,
      visibility: 'private',
      exercises: [
        {
          id: 'we1',
          exerciseId: 'ex1',
          name: 'Bench Press (Barbell)',
          type: 'weight_reps',
          position: 0,
          notes: null,
          defaultRestSec: 90,
          artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
          sets: [
            { id: 's1', position: 0, setKind: 'normal', weightKg: set1Weight, reps: 5, durationS: null, distanceM: null, completedAt: null },
          ],
        },
        {
          id: 'we2',
          exerciseId: 'ex2',
          name: 'Squat (Barbell)',
          type: 'weight_reps',
          position: 1,
          notes: null,
          defaultRestSec: 90,
          artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
          sets: [
            { id: 's2', position: 0, setKind: 'normal', weightKg: 100, reps: 5, durationS: null, distanceM: null, completedAt: null },
          ],
        },
      ],
    });

    const timer = createRestTimer({ now: () => t, alarm: { schedule: jest.fn(), cancel: jest.fn() } });
    const previousSets = new Map();
    const restByExercise = {};

    const renderCountBySetId = new Map<string, number>();
    const origSetRowType = (SetRow as unknown as { type: (...args: unknown[]) => unknown }).type;
    const renderSpy = jest.spyOn(SetRow as unknown as { type: (...args: unknown[]) => unknown }, 'type').mockImplementation(
      (...args: unknown[]) => {
        const props = args[0] as { set: WorkoutSet };
        renderCountBySetId.set(props.set.id, (renderCountBySetId.get(props.set.id) ?? 0) + 1);
        return origSetRowType(...args);
      },
    );

    const w1 = makeWorkout(80);
    const makeScreen = (workout: WorkoutView) => (
      <I18nextProvider i18n={i18n}>
        <ActiveWorkoutScreen
          workout={workout}
          previousSets={previousSets}
          restTimer={timer}
          restByExercise={restByExercise}
          onSetRest={() => ok()}
          onAddExercises={() => undefined}
          onAddSet={() => undefined}
          onChangeSet={() => ok()}
          onDeleteSet={() => null}
          onRestoreSet={() => undefined}
          onMoveExercise={() => ok()}
          onFinish={() => ok()}
          onDiscard={() => undefined}
          onMinimize={() => undefined}
        />
      </I18nextProvider>
    );

    const view = await render(makeScreen(w1));
    expect(renderCountBySetId.get('s1')).toBe(1);
    expect(renderCountBySetId.get('s2')).toBe(1);

    // Structural sharing preserves exercise 2 and its set object while exercise 1's set updates.
    const w2 = reuseUnchanged(w1, makeWorkout(85));
    expect(w2.exercises[1]).toBe(w1.exercises[1]);

    await view.rerender(makeScreen(w2));
    expect(renderCountBySetId.get('s1')).toBeGreaterThan(1);
    expect(renderCountBySetId.get('s2')).toBe(1);
    expect(screen.getByDisplayValue('85')).toBeTruthy();

    renderSpy.mockRestore();
  });
});

describe('SetRow fields inside a scrolling list (#148)', () => {
  const renderRow = (onChange: jest.Mock) =>
    render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={SET}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={onChange}
          onDelete={jest.fn()}
          onSubmitField={jest.fn()}
        />
      </I18nextProvider>,
    );
  let os: jest.ReplaceProperty<typeof Platform.OS> | undefined;
  afterEach(() => os?.restore());

  // The drag itself can only be checked on a phone; this guards the prop that lets the list take it.
  test('Given Android, when a set row renders, then its fields leave drags to the list, select on focus and submit on Enter', async () => {
    os = jest.replaceProperty(Platform, 'OS', 'android');
    await renderRow(jest.fn(() => ok()));

    const [weight, reps] = [screen.getByDisplayValue('80'), screen.getByDisplayValue('8')];
    for (const input of [weight, reps]) {
      expect(input.props.multiline).toBe(true);
      expect(input.props.selectTextOnFocus).toBe(true);
    }
    expect(weight.props.submitBehavior).toBe('submit');
    expect(reps.props.submitBehavior).toBe('blurAndSubmit');
  });

  test('Given a typed value that is not saved, when scrolling takes focus away, then it is saved', async () => {
    os = jest.replaceProperty(Platform, 'OS', 'android');
    const onChange = jest.fn(() => ok());
    await renderRow(onChange);

    await fireEvent.changeText(screen.getByDisplayValue('80'), '82,5');
    await fireEvent(screen.getByDisplayValue('82,5'), 'endEditing');

    expect(onChange).toHaveBeenCalledWith({ weightKg: 82.5, reps: 8 }, undefined);
  });
});
