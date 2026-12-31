import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { useState } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { FlatList, Keyboard } from 'react-native';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ActiveWorkoutScreen, createRestTimer, type WorkoutSet, type WorkoutView } from '@/modules/workout';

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

function makeSet(id: string, position: number, weightKg: number | null = 80, reps: number | null = 8): WorkoutSet {
  return {
    id,
    position,
    setKind: 'normal',
    weightKg,
    reps,
    durationS: null,
    distanceM: null,
    completedAt: null,
  };
}

function makeWorkout(sets: WorkoutSet[], type: WorkoutView['exercises'][number]['type'] = 'weight_reps'): WorkoutView {
  return {
    id: 'w1',
    userId: 'u1',
    title: null,
    notes: null,
    visibility: 'private',
    startedAt: new Date('2026-11-10T17:00:00.000Z'),
    endedAt: null,
    routineId: null,
    exercises: [
      {
        id: 'we1',
        exerciseId: 'ex1',
        name: 'Bench Press',
        type,
        artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
        position: 0,
        defaultRestSec: 90,
        notes: null,
        sets,
      },
    ],
  };
}

function renderHarness(
  initialSets: WorkoutSet[],
  onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined })),
  options: {
    type?: WorkoutView['exercises'][number]['type'];
    onChangeExerciseNotes?: (workoutExerciseId: string, notes: string) => { ok: true; value: undefined };
  } = {},
) {
  const restTimer = createRestTimer({
    now: () => new Date('2026-11-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  function Harness() {
    const [workout, setWorkout] = useState<WorkoutView>(() => makeWorkout(initialSets, options.type));
    return (
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <ActiveWorkoutScreen
            workout={workout}
            previousSets={new Map()}
            restTimer={restTimer}
            restByExercise={{}}
            onSetRest={() => ({ ok: true, value: undefined })}
            onAddExercises={jest.fn()}
            onMinimize={jest.fn()}
            onChangeSet={onChangeSet}
            onChangeExerciseNotes={options.onChangeExerciseNotes}
            onAddSet={(weId) => {
              setWorkout((prev) => ({
                ...prev,
                exercises: prev.exercises.map((ex) =>
                  ex.id === weId
                    ? {
                        ...ex,
                        sets: [...ex.sets, makeSet(`s${ex.sets.length + 1}`, ex.sets.length)],
                      }
                    : ex,
                ),
              }));
            }}
            onDeleteSet={(setId) => {
              let removed: WorkoutSet | null = null;
              setWorkout((prev) => ({
                ...prev,
                exercises: prev.exercises.map((ex) => {
                  const found = ex.sets.find((s) => s.id === setId);
                  if (found) removed = found;
                  return { ...ex, sets: ex.sets.filter((s) => s.id !== setId) };
                }),
              }));
              return removed ? { workoutExerciseId: 'we1', set: removed } : null;
            }}
            onRestoreSet={jest.fn()}
            onFinish={() => ({ ok: true, value: undefined })}
            onMoveExercise={jest.fn()}
            onDiscard={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>
    );
  }
  return render(<Harness />);
}

describe('set list smooth height layout animations (#337)', () => {
  test('Given an active workout, when rendered, then the list, card, and set rows configure 200 ms Reanimated layout transitions and can be dragged by the name', async () => {
    await renderHarness([makeSet('s1', 0), makeSet('s2', 1)]);

    const list = screen.getByTestId('active-workout-list');
    expect(list.props.itemLayoutAnimation).toEqual(expect.objectContaining({ name: 'LinearTransition', durationMs: 200 }));

    const card = screen.getByTestId('exercise-card-we1');
    expect(card.props.layout).toEqual(expect.objectContaining({ name: 'LinearTransition', durationMs: 200 }));

    const row = screen.getByTestId('set-row-anim-s1');
    expect(row.props.layout).toEqual(expect.objectContaining({ name: 'LinearTransition', durationMs: 200 }));
    expect(row.props.entering).toEqual(expect.objectContaining({ name: 'FadeIn', durationMs: 200 }));
    expect(row.props.exiting).toEqual(expect.objectContaining({ name: 'FadeOut', durationMs: 200 }));

    expect(screen.getByAccessibilityHint('Hold inne og dra for å flytte')).toBeTruthy();
  });

  test('Given an active workout, when adding and deleting a set, then the set rows update and logging works immediately', async () => {
    const onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderHarness([makeSet('s1', 0)], onChangeSet);

    await act(async () => {
      fireEvent.press(screen.getByText('+ Legg til sett'));
    });
    expect(screen.getByTestId('set-row-anim-s2')).toBeTruthy();

    // Ticking the newly added set works immediately without waiting for any animation.
    const checkButtons = screen.getAllByText('✓');
    // Index 0 is the column header, index 1 is set 1, index 2 is set 2.
    await act(async () => {
      fireEvent.press(checkButtons[2]!);
    });
    expect(onChangeSet).toHaveBeenCalledWith('s2', expect.objectContaining({ weightKg: 80, reps: 8 }), true);

    await act(async () => {
      fireEvent(screen.getByTestId('set-number-s2'), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    });
    expect(screen.queryByTestId('set-row-anim-s2')).toBeNull();
  });

  test('Given an exercise card, when collapsing and expanding it, then the animated body unmounts and mounts cleanly', async () => {
    await renderHarness([makeSet('s1', 0)]);

    const toggle = screen.getByTestId('exercise-toggle-we1');
    expect(toggle.props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByTestId('exercise-body-we1')).toBeTruthy();

    await act(async () => {
      fireEvent.press(toggle);
    });
    expect(screen.getByTestId('exercise-toggle-we1').props.accessibilityState).toEqual({ expanded: false });
    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-toggle-we1'));
    });
    expect(screen.getByTestId('exercise-toggle-we1').props.accessibilityState).toEqual({ expanded: true });
    const body = screen.getByTestId('exercise-body-we1');
    expect(body.props.layout).toEqual(expect.objectContaining({ name: 'LinearTransition', durationMs: 200 }));
  });

  test('Given an uncommitted weight in a focused set field, when the exercise card is collapsed, then the value is saved before the rows unmount', async () => {
    const onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderHarness([makeSet('s1', 0)], onChangeSet);

    await fireEvent.changeText(screen.getByDisplayValue('80'), '85');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-toggle-we1'));
    });

    expect(onChangeSet).toHaveBeenCalledWith('s1', expect.objectContaining({ weightKg: 85 }), undefined);
    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();
  });

  test('Given uncommitted duration and distance drafts, when the exercise card is collapsed, then both values are saved before the rows unmount', async () => {
    const onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderHarness([{ ...makeSet('s1', 0, null, null), distanceM: 1000, durationS: 300 }], onChangeSet, {
      type: 'distance_duration',
    });

    await fireEvent.changeText(screen.getByDisplayValue('1'), '2,5');
    await fireEvent.changeText(screen.getByDisplayValue('5:00'), '6:30');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-toggle-we1'));
    });

    expect(onChangeSet).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({ distanceM: 2500, durationS: 390 }),
      undefined,
    );
    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();
  });

  test('Given an uncommitted exercise note, when the exercise card is collapsed, then the note is saved before the body unmounts', async () => {
    const onChangeExerciseNotes = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderHarness([makeSet('s1', 0)], undefined, { onChangeExerciseNotes });

    await fireEvent.changeText(screen.getByPlaceholderText('Legg til notat for øvelsen…'), 'Smal grep');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-toggle-we1'));
    });

    expect(onChangeExerciseNotes).toHaveBeenCalledWith('we1', 'Smal grep');
    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();
  });

  test('Given an invalid draft in one row and a valid draft in another, when the exercise card is collapsed, then the card stays open, the invalid text is kept and the valid row is saved', async () => {
    const onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderHarness([makeSet('s1', 0, 80, 8), makeSet('s2', 1, 90, 5)], onChangeSet);

    // Above the stored column's max, so the row's plan rejects it.
    await fireEvent.changeText(screen.getByDisplayValue('80'), '99999');
    await fireEvent.changeText(screen.getByDisplayValue('90'), '95');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-toggle-we1'));
    });

    expect(screen.getByTestId('exercise-toggle-we1').props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByTestId('exercise-body-we1')).toBeTruthy();
    expect(screen.getByDisplayValue('99999')).toBeTruthy();
    expect(screen.getByDisplayValue('95')).toBeTruthy();
    expect(onChangeSet).toHaveBeenCalledWith('s2', expect.objectContaining({ weightKg: 95 }), undefined);
    expect(onChangeSet).not.toHaveBeenCalledWith('s1', expect.anything(), undefined);
  });
});

describe('calm active workout card (#378)', () => {
  test('Given an exercise without a note, then the note field is on the card without opening a menu, and goes away with the sets', async () => {
    await renderHarness([makeSet('s1', 0)], undefined, { onChangeExerciseNotes: () => ({ ok: true, value: undefined }) });
    expect(screen.getByPlaceholderText('Legg til notat for øvelsen…')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: /^Skjul sett for/ }));
    });
    expect(screen.queryByPlaceholderText('Legg til notat for øvelsen…')).toBeNull();
    expect(screen.getByRole('button', { name: /^Vis sett for/ })).toBeTruthy();
  });

  test('Given the note field, when I tap it and the keyboard comes up, then the card scrolls to the top so its name and sets stay visible', async () => {
    const listeners = new Map<string, () => void>();
    const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
      listeners.set(event, listener as () => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
    const scroll = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      await renderHarness([makeSet('s1', 0)], undefined, { onChangeExerciseNotes: () => ({ ok: true, value: undefined }) });
      await act(async () => {
        fireEvent(screen.getByPlaceholderText('Legg til notat for øvelsen…'), 'focus');
      });
      scroll.mockClear();
      await act(async () => {
        listeners.get('keyboardDidShow')?.();
      });
      expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ index: 0, viewPosition: 0 }));
    } finally {
      scroll.mockRestore();
      listen.mockRestore();
    }
  });

  test('Given an exercise without a rest time, then the rest button stands under the sets and says it is off', async () => {
    await renderHarness([makeSet('s1', 0)]);
    const body = within(screen.getByTestId('exercise-body-we1'));
    expect(body.getByRole('button', { name: 'Hviletimer: Av' })).toBeTruthy();
    expect(body.getByText('+ Legg til sett')).toBeTruthy();
  });
});
