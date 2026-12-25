import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { router } from 'expo-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Platform } from 'react-native';

import type { AppDb } from '@/db';
import { bodyMeasurements, exerciseRest, exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { clearToast, ConfirmDialogHost, ToastHost } from '@/lib/ui';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { SettingsScreen } from '@/modules/profile';
import { saveRoutine } from '@/modules/routines';
import {
  finishWorkout,
  formatField,
  getWorkoutView,
  planSetCommit,
  type RepositoryDeps,
  SetRow,
  startWorkoutFromPlan,
  updateSet,
  WorkoutHistoryCard,
  type WorkoutSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const T0 = new Date('2026-12-10T17:00:00.000Z');

let mockOffline = false;
jest.mock('@/modules/auth', () => ({
  useAuth: () =>
    mockOffline
      ? { session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }
      : { session: { user: { id: '00000000-0000-4000-8000-000000000001', email: 'test@example.com', created_at: '2026-12-01T08:00:00Z' } }, offline: false },
  signOut: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../UsernameSetting', () => ({ UsernameSetting: () => null }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));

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

describe('Settings screen, theme, accent and kg/lbs (#155, #97)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockOffline = false;
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  test('Given a user switches unit from kg to lbs in Settings, when viewing history or logging a set, then weights display and log in lbs while SQLite stays canonical kg', async () => {
    const kv = memoryStore();
    const store = createPreferencesStore(kv);

    // Log a 100 kg x 5 set canonically in SQLite.
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, USER, started.value);
    const workout = getWorkoutView(db, started.value)!;

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
          <WorkoutHistoryCard workout={workout} onDelete={jest.fn()} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    // Initially displays kg (500 kg volume).
    expect(screen.getByText(/500 kg/)).toBeTruthy();

    // Switch to lbs in Settings.
    await fireEvent.press(screen.getByRole('radio', { name: 'lbs' }));
    expect(store.get().weightUnit).toBe('lbs');

    // History card now displays volume in lbs (500 * 2.2046226 = 1102,3 lbs).
    expect(screen.getByText(/1\s?102,3 lbs/)).toBeTruthy();

    // Logging 220,5 lbs converts back to canonical ~100 kg for DB storage, and formats back to 220,5.
    const commit = planSetCommit(['weight', 'reps'], ['220,5', '5'], true, ['weight', 'reps'], 'lbs');
    expect(commit.kind).toBe('save');
    if (commit.kind === 'save') {
      expect(commit.values.weightKg).toBeCloseTo(100, 1);
      expect(
        formatField(
          'weight',
          { weightKg: commit.values.weightKg ?? null, reps: 5, durationS: null, distanceM: null },
          ',',
          'lbs',
        ),
      ).toBe('220,5');
    }

    // Stored DB value remains canonical 100 kg.
    expect(getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.weightKg).toBe(100);
  });

  test('Given a user picks Dark mode and Petrol accent in Settings, when the store is reloaded, then both choices persist and removed options are absent', async () => {
    const kv = memoryStore();
    const store = createPreferencesStore(kv);

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.queryByTestId('settings-accent-indigo')).toBeNull();
    expect(screen.queryByTestId('settings-default-rest')).toBeNull();
    expect(screen.queryByTestId('settings-keep-awake')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: 'Mørk' }));
    await fireEvent.press(screen.getByTestId('settings-accent-petrol'));

    const reloaded = createPreferencesStore(kv);
    expect(reloaded.get().themeMode).toBe('dark');
    expect(reloaded.get().accent).toBe('petrol');
  });

  test('Given lbs mode and a set stored as 100 kg, when ticking the set without editing weight, then canonical 100 kg is preserved without rounding drift', async () => {
    const store = createPreferencesStore(memoryStore());
    store.set({ weightUnit: 'lbs' });
    const onChange = jest.fn(() => ok());
    const set: WorkoutSet = {
      id: '00000000-0000-4000-8000-000000000201',
      position: 0,
      setKind: 'normal',
      weightKg: 100,
      reps: 5,
      durationS: null,
      distanceM: null,
      completedAt: null,
    };

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SetRow
            index={0}
            set={set}
            fields={['weight', 'reps']}
            required={['reps']}
            previous={null}
            canDelete={false}
            onChange={onChange}
            onDelete={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByDisplayValue('220,5')).toBeTruthy();
    await fireEvent.press(screen.getByText('✓'));

    expect(onChange).toHaveBeenCalledWith({ weightKg: 100, reps: 5 }, true);
  });

  test('Given offline mode, when Settings is opened, then appearance, units and language work and sign out is hidden', async () => {
    mockOffline = true;
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByTestId('settings-theme-control')).toBeTruthy();
    expect(screen.getByTestId('settings-unit-control')).toBeTruthy();
    expect(screen.getByText('Språk')).toBeTruthy();
    expect(screen.queryByText('Logg ut')).toBeNull();
    expect(screen.queryByTestId('settings-sync-status')).toBeNull();
  });

  function finishOneWorkout(title: string) {
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, USER, started.value, { title });
  }

  test('Given finished workouts, when I press Eksporter til CSV in Settings, then the share sheet opens with a CSV file of my finished workouts', async () => {
    finishOneWorkout('Push A');
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('settings-export-csv'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));

    const [uri, options] = (Sharing.shareAsync as jest.Mock).mock.calls[0]!;
    expect(uri).toMatch(/\.csv$/);
    expect(options).toEqual(expect.objectContaining({ mimeType: 'text/csv' }));
    const lines = new File(uri).textSync().split('\n');
    expect(lines[0]).toBe(
      'title,start_time,end_time,description,exercise_title,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,start_utc_offset,end_utc_offset',
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('Push A');
    expect(lines[1]).toContain('Bench Press (Barbell)');
  });

  test('Given no finished workouts, when I press Eksporter til CSV, then I see a message and nothing is shared', async () => {
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('settings-export-csv'));
    expect(await screen.findByText('Ingen økter å eksportere')).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  test.each([
    ['signed in', false],
    ['offline mode', true],
  ])('Given %s, when Settings is opened, then the Hevy key row is there only with an account (#18)', async (_name, offline) => {
    mockOffline = offline;
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    expect(screen.queryByTestId('settings-hevy-key') === null).toBe(offline);
  });

  test('Given offline mode with a finished workout, when I press Eksporter til CSV, then the local workout is still shared', async () => {
    mockOffline = true;
    finishOneWorkout('Offline Push');
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('settings-export-csv'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    const uri = (Sharing.shareAsync as jest.Mock).mock.calls[0]![0] as string;
    expect(new File(uri).textSync()).toContain('Offline Push');
  });

  test('Given sharing is unavailable or fails, when exporting CSV, then an accurate message or error code is shown', async () => {
    finishOneWorkout('Push B');
    const store = createPreferencesStore(memoryStore());
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('settings-export-csv'));
    expect(await screen.findByText('Deling er ikke tilgjengelig på denne enheten.')).toBeTruthy();

    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    await fireEvent.press(screen.getByTestId('settings-export-csv'));
    expect(await screen.findByText('Kunne ikke eksportere dataene (SP-PROFILE-001). Prøv igjen.')).toBeTruthy();
  });

  test('#27 Given workouts and routines, when I press Eksporter til JSON, then the file has all of mine and nothing of other users', async () => {
    finishOneWorkout('Push A');
    const other = '00000000-0000-4000-8000-0000000000ff';
    const saved = saveRoutine(deps, USER, { name: 'My routine', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    const theirs = saveRoutine(deps, other, { name: 'Their routine', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    expect(saved.ok && theirs.ok).toBe(true);
    const started = startWorkoutFromPlan(deps, other, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    finishWorkout(deps, other, started.value, { title: 'Their workout' });

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByTestId('settings-export-json'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));

    const [uri, options] = (Sharing.shareAsync as jest.Mock).mock.calls[0]!;
    expect(options).toEqual(expect.objectContaining({ mimeType: 'application/json' }));
    const data = JSON.parse(new File(uri).textSync());
    expect(data.workouts.map((w: { title: string }) => w.title)).toEqual(['Push A']);
    expect(data.workouts[0].exercises[0].sets[0]).toMatchObject({ weightKg: 100, reps: 5 });
    expect(data.routines.map((r: { name: string }) => r.name)).toEqual(['My routine']);
  });

  async function renderSettings() {
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <SettingsScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
  }

  async function exportedJson() {
    await fireEvent.press(screen.getByTestId('settings-export-json'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    return JSON.parse(new File((Sharing.shareAsync as jest.Mock).mock.calls[0]![0]).textSync());
  }

  test('#36 Given own exercises, rest times, body measurements and an account, when I export JSON, then the file has them and nothing of other users', async () => {
    const other = '00000000-0000-4000-8000-0000000000ff';
    const own = '00000000-0000-4000-8000-0000000000a1';
    const theirs = '00000000-0000-4000-8000-0000000000a2';
    db.insert(exercises)
      .values([
        { id: own, name: 'My press', type: 'weight_reps', isCustom: true, ownerId: USER },
        { id: theirs, name: 'Their press', type: 'weight_reps', isCustom: true, ownerId: other },
      ])
      .run();
    db.insert(exerciseRest)
      .values([
        { userId: USER, exerciseId: BENCH, restSec: 120, updatedAt: T0 },
        { userId: other, exerciseId: BENCH, restSec: 30, updatedAt: T0 },
      ])
      .run();
    const day2 = new Date('2026-12-09T12:00:00.000Z');
    db.insert(bodyMeasurements)
      .values([
        { id: 'm1', userId: USER, measuredAt: T0, weightKg: 80.5, updatedAt: T0 },
        { id: 'm2', userId: USER, measuredAt: day2, fatPercent: 15, waistCm: 82, updatedAt: T0 },
        { id: 'm3', userId: other, measuredAt: T0, weightKg: 99, hipsCm: 101, updatedAt: T0 },
      ])
      .run();

    await renderSettings();
    const data = await exportedJson();

    expect(data.profile).toEqual({
      id: USER,
      email: 'test@example.com',
      createdAt: '2026-12-01T08:00:00Z',
      language: 'system',
      settings: { themeMode: 'system', accent: 'blue', weightUnit: 'kg', restSoundEnabled: true },
    });
    expect(data.customExercises.map((e: { name: string }) => e.name)).toEqual(['My press']);
    expect(data.restTimes).toEqual([{ exerciseId: BENCH, name: 'Bench Press (Barbell)', restSec: 120 }]);
    expect(data.bodyWeights).toEqual([{ date: T0.toISOString(), weightKg: 80.5 }]);
    expect(data.bodyMeasurements).toEqual([{ date: day2.toISOString(), fatPercent: 15, waistCm: 82 }]);
  });

  test('#36 Given an account with nothing logged, when I export JSON, then the profile is still exported', async () => {
    await renderSettings();
    const data = await exportedJson();
    expect(data.profile.email).toBe('test@example.com');
    expect(data.workouts).toEqual([]);
  });

  test('#36 Given offline mode with nothing logged, when I export JSON, then I see a message and nothing is shared', async () => {
    mockOffline = true;
    await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-export-json'));
    expect(await screen.findByText('Ingenting å eksportere ennå.')).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  test('#36 Given Settings is open, when I press Personvernerklæring, then the privacy statement opens', async () => {
    const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
    await renderSettings();
    await fireEvent.press(screen.getByText('Personvernerklæring'));
    expect(push).toHaveBeenCalledWith('/privacy');
    push.mockRestore();
  });

  describe('Android: save the export on the phone (#341)', () => {
    let pick: jest.SpyInstance;
    let folder: Directory;

    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
      folder = new Directory(Paths.document, 'picked');
      if (folder.exists) folder.delete();
      folder.create();
      pick = jest.spyOn(Directory, 'pickDirectoryAsync').mockResolvedValue(folder);
      finishOneWorkout('Push A');
    });

    afterEach(async () => {
      jest.restoreAllMocks();
      await act(async () => clearToast());
    });

    async function openExport(button: 'settings-export-csv' | 'settings-export-json') {
      await render(
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={createPreferencesStore(memoryStore())}>
            <SettingsScreen deps={deps} />
            <ConfirmDialogHost />
            <ToastHost />
          </PreferencesProvider>
        </I18nextProvider>,
      );
      await fireEvent.press(screen.getByTestId(button));
      await screen.findByText('Lagre på telefonen');
    }

    test('Given a finished workout, when I save the CSV and pick a folder, then the file is there and nothing is shared', async () => {
      await openExport('settings-export-csv');
      await fireEvent.press(screen.getByText('Lagre på telefonen'));
      expect(await screen.findByText('Filen er lagret')).toBeTruthy();
      expect(new File(folder, 'stormfit-workouts.csv').textSync()).toContain('Push A');
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
    });

    test('Given a finished workout, when I save the JSON and pick a folder, then the file has the workout', async () => {
      await openExport('settings-export-json');
      await fireEvent.press(screen.getByText('Lagre på telefonen'));
      expect(await screen.findByText('Filen er lagret')).toBeTruthy();
      const data = JSON.parse(new File(folder, 'stormfit-data.json').textSync());
      expect(data.workouts[0]).toMatchObject({ title: 'Push A' });
    });

    test('Given the export choice, when I press Del, then the share sheet opens as before', async () => {
      await openExport('settings-export-csv');
      await fireEvent.press(screen.getByText('Del'));
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
      expect(pick).not.toHaveBeenCalled();
    });

    test('Given the export choice, when I press Avbryt, then nothing is saved or shared and I can export again', async () => {
      await openExport('settings-export-csv');
      await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
      await waitFor(() => expect(screen.getByTestId('settings-export-csv')).toBeEnabled());
      expect(pick).not.toHaveBeenCalled();
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
    });

    test('Given the folder picker, when I leave it without choosing, then there is no message and I can export again', async () => {
      pick.mockRejectedValue(Object.assign(new Error('The file picker was cancelled by the user'), { code: 'ERR_PICKER_CANCELLED' }));
      await openExport('settings-export-csv');
      await fireEvent.press(screen.getByText('Lagre på telefonen'));
      await waitFor(() => expect(screen.getByTestId('settings-export-csv')).toBeEnabled());
      expect(pick).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('settings-export-message')).toBeNull();
      expect(screen.queryByText('Filen er lagret')).toBeNull();
    });

    test('Given a folder that cannot be written to, when I save, then I see the error code and no half file is left', async () => {
      jest.spyOn(File.prototype, 'write').mockImplementation(() => {
        throw new Error('disk full');
      });
      await openExport('settings-export-csv');
      await fireEvent.press(screen.getByText('Lagre på telefonen'));
      expect(await screen.findByText('Kunne ikke eksportere dataene (SP-PROFILE-001). Prøv igjen.')).toBeTruthy();
      expect(new File(folder, 'stormfit-workouts.csv').exists).toBe(false);
    });
  });
});
