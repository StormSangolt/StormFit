import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { eq } from 'drizzle-orm';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard, Platform } from 'react-native';

import type { AppDb } from '@/db';
import { bodyMeasurements, outbox } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { notify } from '@/lib/ErrorView';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ConfirmDialogHost } from '@/lib/ui';
import {
  BodyWeightScreen,
  deleteBodyWeight,
  deleteOtherMeasurements,
  listBodyWeights,
  logBodyWeight,
  PROFILE_ERRORS,
} from '@/modules/profile';
import { pullOwnData, pushOutbox, writeAndQueue } from '@/modules/sync';
import type { RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
// Local noon on 12 Dec 2026, so the local day is the same in every time zone the tests run in.
const NOW = new Date(2026, 11, 12, 12);
const DEC_1 = new Date(2026, 11, 1, 8);
const DEC_10 = new Date(2026, 11, 10, 8);

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }),
}));
jest.mock('@/lib/ErrorView', () => ({ ...jest.requireActual('@/lib/ErrorView'), notify: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
// The test plays SQLite's change listener, so the screen re-reads after a write as in the app.
let emit: (tableName: string) => void = () => undefined;
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: (listener: (e: { tableName: string }) => void) => {
    emit = (tableName) => listener({ tableName });
    return { remove: () => undefined };
  },
}));

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
    emit('body_measurements');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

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

function outboxRows(db: AppDb) {
  return db
    .select()
    .from(outbox)
    .where(eq(outbox.entity, 'workouts.body_measurements'))
    .all()
    .map((row) => ({ ...row, payload: JSON.parse(String(row.payload)) as Record<string, unknown> }));
}

async function renderScreen(deps: RepositoryDeps, weightUnit: 'kg' | 'lbs' = 'kg') {
  const store = createPreferencesStore(memoryStore());
  store.set({ weightUnit });
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={store}>
        <BodyWeightScreen deps={deps} />
        <ConfirmDialogHost />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

describe('Body weight log (#35)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => NOW, newId: sequentialIds() };
  });

  test('Given I log 80 kg on 1 December and 78 kg on 10 December, when I open body weight, then both entries are listed newest first and the graph shows both points', async () => {
    expect(logBodyWeight(deps, USER, { date: DEC_1, weightKg: 80 }).ok).toBe(true);
    expect(logBodyWeight(deps, USER, { date: DEC_10, weightKg: 78 }).ok).toBe(true);

    await renderScreen(deps);

    const list = listBodyWeights(db, USER);
    expect(list.map((e) => e.weightKg)).toEqual([78, 80]);
    expect(screen.getAllByText(/^\d+ kg$/).map((n) => n.props.children)).toEqual(
      expect.arrayContaining(['78 kg', '80 kg']),
    );
    expect(screen.queryByTestId('trend-chart-empty')).toBeNull();
    expect(screen.getByTestId('trend-chart').props.accessibilityLabel).toMatch(/med 2 punkter/);
  });

  test('Given an empty log, when I type a weight and press save, then the entry appears in the list', async () => {
    await renderScreen(deps);

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '81,5');
    await press('body-weight-save');

    const [entry] = listBodyWeights(db, USER);
    expect(entry?.weightKg).toBe(81.5);
    expect(screen.getByTestId(`body-weight-row-${entry!.id}`)).toBeTruthy();
  });

  test('Given the keyboard is up, when I save, then it closes only once the weight is stored (#372)', async () => {
    await renderScreen(deps);
    const dismiss = jest.spyOn(Keyboard, 'dismiss');

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '5');
    await press('body-weight-save');
    expect(screen.getByTestId('body-weight-error')).toBeTruthy();
    expect(dismiss).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '81,5');
    await press('body-weight-save');
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  test('Given a weight saved for an older day, when I save the next one, then it is for today and the old one is kept (#311)', async () => {
    await renderScreen(deps);
    await act(async () => void screen.getByTestId('body-weight-date').props.onValueChange({}, DEC_10));
    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '82,4');
    await press('body-weight-save');
    expect(notify).toHaveBeenCalledWith('Vekt lagret for 10. des. 2026');

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '83,1');
    await press('body-weight-save');

    expect(listBodyWeights(db, USER).map((e) => [e.date.getDate(), e.weightKg])).toEqual([
      [12, 83.1],
      [10, 82.4],
    ]);
  });

  test('Given Android, when I pick a day in the calendar, then it is the app\'s own, starts on Monday, stops at today and the weight gets that day (#323)', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await renderScreen(deps);
      await press('body-weight-date');
      expect(screen.getAllByTestId('day-calendar-weekday').map((day) => day.props.children)).toEqual(['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']);
      expect(screen.getByTestId('day-calendar-title')).toHaveTextContent('Desember 2026 ▾');
      expect(screen.getByTestId('day-calendar-day-13').props.accessibilityState.disabled).toBe(true);

      await press('day-calendar-day-10');
      expect(screen.queryByTestId('body-weight-date-sheet')).toBeNull();
      await fireEvent.changeText(screen.getByTestId('body-weight-input'), '82,4');
      await press('body-weight-save');
      expect(listBodyWeights(db, USER).map((e) => [e.date.getDate(), e.weightKg])).toEqual([[10, 82.4]]);
    } finally {
      os.restore();
    }
  });

  test('Given 80 kg logged today, when I log 79 kg on the same day, then that day has one entry with 79 kg and the same id', () => {
    const first = logBodyWeight(deps, USER, { date: NOW, weightKg: 80 });
    const second = logBodyWeight(deps, USER, { date: new Date(2026, 11, 12, 20), weightKg: 79 });

    if (!first.ok || !second.ok) throw new Error('log failed');
    expect(second.value.id).toBe(first.value.id);
    expect(listBodyWeights(db, USER)).toEqual([{ id: first.value.id, date: new Date(2026, 11, 12, 12), weightKg: 79 }]);
    // The two upserts for the same row are merged into one outbox entry.
    expect(outboxRows(db)).toHaveLength(1);
    expect(outboxRows(db)[0]!.payload).toMatchObject({ id: first.value.id, weight_kg: 79 });
  });

  test('Given a logged entry, when I delete it and confirm, then it leaves the list and a delete is queued for sync', async () => {
    const logged = logBodyWeight(deps, USER, { date: DEC_10, weightKg: 78 });
    if (!logged.ok) throw new Error(logged.code);
    await renderScreen(deps);

    await fireEvent.press(screen.getByTestId(`body-weight-delete-${logged.value.id}`));
    await press('confirm-dialog-confirm');

    expect(listBodyWeights(db, USER)).toEqual([]);
    expect(db.select().from(bodyMeasurements).all()).toEqual([]);
    const queued = outboxRows(db);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ entityId: logged.value.id, op: 'delete' });
  });

  describe('imported fat percentage and measurements (#376)', () => {
    const OTHER_USER = '00000000-0000-4000-8000-000000000099';
    const ONLY_WAIST = '00000000-0000-4000-8000-0000000000a1';
    const WITH_WEIGHT = '00000000-0000-4000-8000-0000000000a2';
    const NOT_MINE = '00000000-0000-4000-8000-0000000000a3';

    function addImported() {
      db.insert(bodyMeasurements)
        .values([
          { id: ONLY_WAIST, userId: USER, measuredAt: DEC_1, waistCm: 82, updatedAt: DEC_1 },
          { id: WITH_WEIGHT, userId: USER, measuredAt: DEC_10, weightKg: 78, fatPercent: 15, updatedAt: DEC_10 },
          { id: NOT_MINE, userId: OTHER_USER, measuredAt: DEC_10, waistCm: 90, updatedAt: DEC_10 },
        ])
        .run();
    }

    test('Given imported measurements on two days, when I delete them and confirm, then the weight stays and both changes are queued for sync', async () => {
      addImported();
      await renderScreen(deps);
      expect(screen.getByText('Du har importert fettprosent eller kroppsmål for 2 dager.')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('body-weight-other-delete'));
      await press('confirm-dialog-confirm');

      expect(screen.queryByTestId('body-weight-other')).toBeNull();
      const mine = db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, USER)).all();
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ id: WITH_WEIGHT, measuredAt: DEC_10, weightKg: 78, fatPercent: null, updatedAt: NOW });
      const queued = outboxRows(db);
      expect(queued).toHaveLength(2);
      expect(queued.find((row) => row.entityId === ONLY_WAIST)).toMatchObject({ op: 'delete' });
      expect(queued.find((row) => row.entityId === WITH_WEIGHT)).toMatchObject({ op: 'upsert' });
      const other = db.select().from(bodyMeasurements).where(eq(bodyMeasurements.id, NOT_MINE)).get();
      expect(other?.waistCm).toBe(90);
    });

    test('Given I deleted measurements offline, when both phones sync, then only the weight is left on the server and on the other phone', async () => {
      const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: DEC_10, advancePerRowMs: 1000 });
      const phone2 = await createTestDb();
      addImported();
      const rows = db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, USER)).all();
      db.transaction((tx) => {
        for (const row of rows) writeAndQueue(tx, deps, 'workouts.body_measurements', row);
      });
      await pushOutbox(db, cloud.remoteFor(USER), deps.now, USER);
      await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => NOW.getTime() });
      expect(phone2.select().from(bodyMeasurements).all()).toHaveLength(2);

      expect(deleteOtherMeasurements(deps, USER).ok).toBe(true);
      cloud.tick(60_000);
      await pushOutbox(db, cloud.remoteFor(USER), deps.now, USER);
      await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => NOW.getTime() });

      const onServer = cloud.table('workouts.body_measurements');
      expect([...onServer.keys()]).toEqual([WITH_WEIGHT]);
      expect(onServer.get(WITH_WEIGHT)).toMatchObject({ weight_kg: 78, fat_percent: null });
      const left = phone2.select().from(bodyMeasurements).all();
      expect(left).toHaveLength(1);
      expect(left[0]).toMatchObject({ id: WITH_WEIGHT, weightKg: 78, fatPercent: null });
    });

    test('Given imported measurements, when I cancel, then nothing is deleted or queued', async () => {
      addImported();
      await renderScreen(deps);

      await fireEvent.press(screen.getByTestId('body-weight-other-delete'));
      await press('confirm-dialog-cancel');

      expect(db.select().from(bodyMeasurements).all()).toHaveLength(3);
      expect(outboxRows(db)).toEqual([]);
    });

    test('Given only body weight, when I open body weight, then nothing about measurements is shown', async () => {
      logBodyWeight(deps, USER, { date: DEC_10, weightKg: 78 });
      await renderScreen(deps);

      expect(screen.queryByTestId('body-weight-other')).toBeNull();
    });
  });

  test('Given an entry of another user, when I try to delete it, then it fails with not found', () => {
    const logged = logBodyWeight(deps, '00000000-0000-4000-8000-000000000099', { date: DEC_10, weightKg: 78 });
    if (!logged.ok) throw new Error(logged.code);
    expect(deleteBodyWeight(deps, USER, logged.value.id)).toEqual({
      ok: false,
      code: PROFILE_ERRORS.bodyWeightNotFound.code,
    });
  });

  test('Given unit lbs, when I log 176,4 lbs, then it is stored in kg and shown in lbs', async () => {
    await renderScreen(deps, 'lbs');

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '176,4');
    await press('body-weight-save');

    const [entry] = listBodyWeights(db, USER);
    expect(entry?.weightKg).toBe(80.01);
    expect(screen.getAllByText('176,4 lbs').length).toBeGreaterThan(0);
    expect(screen.queryByText(/kg$/)).toBeNull();
  });

  test('Given no network (offline mode), when I log a weight, then the row and its outbox upsert are written locally', () => {
    const result = logBodyWeight(deps, USER, { date: DEC_10, weightKg: 78 });
    if (!result.ok) throw new Error(result.code);

    const queued = outboxRows(db);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ entityId: result.value.id, op: 'upsert' });
    expect(queued[0]!.payload).toMatchObject({ id: result.value.id, user_id: USER, weight_kg: 78 });
  });

  test('Given a weight outside the allowed range or a future date, when I log it, then nothing is written and a profile error code is returned', async () => {
    expect(logBodyWeight(deps, USER, { date: DEC_10, weightKg: 5 })).toEqual({
      ok: false,
      code: PROFILE_ERRORS.bodyWeightInvalid.code,
    });
    expect(logBodyWeight(deps, USER, { date: DEC_10, weightKg: 401 })).toEqual({
      ok: false,
      code: PROFILE_ERRORS.bodyWeightInvalid.code,
    });
    expect(logBodyWeight(deps, USER, { date: new Date(2026, 11, 13, 9), weightKg: 80 })).toEqual({
      ok: false,
      code: PROFILE_ERRORS.bodyWeightFutureDate.code,
    });
    expect(listBodyWeights(db, USER)).toEqual([]);
    expect(outboxRows(db)).toEqual([]);

    await renderScreen(deps);
    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '5');
    await press('body-weight-save');
    expect(screen.getByTestId('body-weight-error')).toBeTruthy();
  });

  test('Given two phones logged the same day and both rows arrived by sync, when reading, then the latest edit comes first every time', async () => {
    const db = await createTestDb();
    const day = new Date(2026, 11, 10, 12);
    db.insert(bodyMeasurements)
      .values([
        { id: '00000000-0000-4000-8000-0000000000b1', userId: USER, measuredAt: day, weightKg: 80, updatedAt: new Date(2026, 11, 10, 8) },
        { id: '00000000-0000-4000-8000-0000000000a1', userId: USER, measuredAt: day, weightKg: 79, updatedAt: new Date(2026, 11, 10, 20) },
      ])
      .run();

    const list = listBodyWeights(db, USER);

    expect(list.map((entry) => entry.weightKg)).toEqual([79, 80]);
  });

  test('Given entries more than a week apart, when I open body weight, then the 7-day average and the change per week are shown in kg', async () => {
    logBodyWeight(deps, USER, { date: DEC_1, weightKg: 80 });
    logBodyWeight(deps, USER, { date: new Date(2026, 11, 8, 8), weightKg: 79 });

    await renderScreen(deps);

    const trend = within(screen.getByTestId('body-weight-trend'));
    expect(trend.getByText('7-dagers snitt')).toBeTruthy();
    expect(trend.getByText('79 kg')).toBeTruthy();
    expect(trend.getByText('Per uke, siste 4 uker')).toBeTruthy();
    expect(trend.getByText(/^[-−]1 kg$/)).toBeTruthy();
    expect(screen.getByTestId('trend-chart-legend')).toBeTruthy();
  });

  test('Given unit lbs, when I open body weight, then the average and the change per week are in lbs', async () => {
    logBodyWeight(deps, USER, { date: DEC_1, weightKg: 80 });
    logBodyWeight(deps, USER, { date: new Date(2026, 11, 8, 8), weightKg: 81 });

    await renderScreen(deps, 'lbs');

    const trend = within(screen.getByTestId('body-weight-trend'));
    expect(trend.getByText('178,6 lbs')).toBeTruthy();
    expect(trend.getByText('+2,2 lbs')).toBeTruthy();
  });

  test('Given a change that rounds to nothing, when I open body weight, then it reads 0 without a sign', async () => {
    logBodyWeight(deps, USER, { date: DEC_1, weightKg: 80 });
    logBodyWeight(deps, USER, { date: new Date(2026, 11, 8, 8), weightKg: 79.98 });

    await renderScreen(deps);

    expect(within(screen.getByTestId('body-weight-trend')).getByText('0 kg')).toBeTruthy();
  });

  test('Given one entry, when I open body weight, then the change per week is a dash', async () => {
    logBodyWeight(deps, USER, { date: DEC_10, weightKg: 78 });

    await renderScreen(deps);

    const trend = within(screen.getByTestId('body-weight-trend'));
    expect(trend.getByText('78 kg')).toBeTruthy();
    expect(trend.getByText('–')).toBeTruthy();
  });
});
