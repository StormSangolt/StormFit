import { render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { ExerciseType } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  ActiveWorkoutScreen,
  createRestTimer,
  formatPreviousSet,
  WorkoutDetailScreen,
  WorkoutEditScreen,
  type WorkoutView,
} from '@/modules/workout';

function i18nFor(lng: 'nb' | 'en') {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    resources,
    defaultNS,
    ns: Object.keys(resources.nb),
    lng,
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return i18n;
}

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

function workout(type: ExerciseType, weightKg: number | null): WorkoutView {
  return {
    id: 'w1',
    userId: 'u1',
    title: null,
    notes: null,
    visibility: 'private',
    startedAt: new Date('2026-12-10T17:00:00.000Z'),
    endedAt: null,
    routineId: null,
    exercises: [
      {
        id: 'we1',
        exerciseId: 'fee12acb-75aa-5991-ad21-fc490ba2b131',
        name: 'Pull Up (Assisted)',
        type,
        artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
        position: 0,
        defaultRestSec: 90,
        notes: null,
        sets: [
          {
            id: 's1',
            position: 0,
            setKind: 'normal',
            weightKg,
            reps: 8,
            durationS: null,
            distanceM: null,
            completedAt: null,
          },
        ],
      },
    ],
  };
}

const noop = jest.fn();

async function show(lng: 'nb' | 'en', node: React.ReactElement) {
  await render(
    <I18nextProvider i18n={i18nFor(lng)}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>{node}</PreferencesProvider>
    </I18nextProvider>,
  );
}

function active(view: WorkoutView) {
  const restTimer = createRestTimer({
    now: () => new Date('2026-12-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  return (
    <ActiveWorkoutScreen
      workout={view}
      previousSets={new Map()}
      restTimer={restTimer}
      onChangeSet={noop}
      onAddSet={noop}
      onDeleteSet={noop}
      onRestoreSet={noop}
      restByExercise={{}}
      onSetRest={noop}
      onAddExercises={noop}
      onMinimize={noop}
      onMoveExercise={noop}
      onFinish={noop}
      onDiscard={noop}
    />
  );
}

function editing(view: WorkoutView) {
  return (
    <WorkoutEditScreen
      workout={view}
      newId={() => 'new'}
      now={() => new Date('2026-12-10T18:00:00.000Z')}
      takePicked={() => []}
      onAddExercises={noop}
      onSave={noop}
      onClose={noop}
    />
  );
}

describe('assisted weight is labelled as help (#61)', () => {
  test.each([
    ['nb', 'Hjelp (kg)'],
    ['en', 'Assist (kg)'],
  ] as const)('given bodyweight_assisted, the active workout shows help (%s)', async (lng, header) => {
    await show(lng, active(workout('bodyweight_assisted', null)));
    expect(screen.getByText(header)).toBeTruthy();
    expect(screen.getByPlaceholderText('−kg')).toBeTruthy();
  });

  test('given bodyweight_assisted, the editor shows help', async () => {
    await show('nb', editing(workout('bodyweight_assisted', null)));
    expect(screen.getByText('Hjelp (kg)')).toBeTruthy();
    expect(screen.getByPlaceholderText('−kg')).toBeTruthy();
  });

  test('given bodyweight_assisted, the saved workout shows the weight with a minus', async () => {
    await show('nb', <WorkoutDetailScreen workout={workout('bodyweight_assisted', 20)} onBack={noop} />);
    expect(screen.getByText('−20 kg × 8')).toBeTruthy();
  });

  test('given no help logged, there is no minus', () => {
    const values = { weightKg: 0, reps: 8, durationS: null, distanceM: null };
    expect(formatPreviousSet(['weight', 'reps'], values, ',', true, 'kg', true)).toBe('0 kg × 8');
  });

  test('given weight_reps, the kg header and the saved set are unchanged', async () => {
    await show('nb', active(workout('weight_reps', null)));
    expect(screen.getByText('kg')).toBeTruthy();
    expect(screen.getByPlaceholderText('kg')).toBeTruthy();
    expect(screen.queryByText('Hjelp (kg)')).toBeNull();
  });
});
