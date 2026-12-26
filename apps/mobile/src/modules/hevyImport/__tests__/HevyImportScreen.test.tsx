import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { type ComponentProps, createRef } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import type { GuardedCancel } from '@/lib/useLeaveGuard';
import { seedExerciseLibrary } from '@/modules/exercises';
import { HevyImportScreen } from '@/modules/hevyImport';
import { saveRoutine } from '@/modules/routines';
import { listFinishedWorkoutIds, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { getWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const { readFileSync } = jest.requireActual('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const SAMPLE = readFileSync('src/modules/hevyImport/__tests__/fixtures/hevy-sample.csv', 'utf8');
const library = TEST_EXERCISES;

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('#85 Hevy import screen', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 0;
    deps = { db, now: () => new Date('2026-12-10T17:00:00.000Z'), newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    seedExerciseLibrary(db, library);
  });

  const onMakeRoutine = jest.fn();

  const show = (text = SAMPLE, guard: Partial<ComponentProps<typeof HevyImportScreen>> = {}) =>
    render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <I18nextProvider i18n={i18n}>
          <HevyImportScreen deps={deps} userId={USER} pickFile={async () => ok({ name: 'workouts.csv', text })} onClose={jest.fn()} onMakeRoutine={onMakeRoutine} {...guard} />
        </I18nextProvider>
      </SafeAreaProvider>,
    );

  it('Given a Hevy CSV, when I choose it, then I see the count and what is skipped; when I import, then the workouts are saved, and choosing it again imports nothing', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));

    expect(await screen.findByText('2 økter blir importert, 10 sett')).toBeTruthy();
    expect(screen.getByText('Hoppet over eller endret')).toBeTruthy();
    expect(screen.getByText(/«Legs» .* venter fordi Mystery Machine Press ikke finnes i øvelsesbiblioteket/)).toBeTruthy();
    expect(screen.getByText('• 1 tomt sett (uten vekt, reps eller tid)')).toBeTruthy();
    expect(listFinishedWorkoutIds(db, USER)).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Importer 2 økter' }));
    expect(await screen.findByText('Importerte 2 økter, 10 sett')).toBeTruthy();
    expect(listFinishedWorkoutIds(db, USER)).toHaveLength(2);
  });

  it('#27 Given an unknown exercise, when I search and choose one, then the workout is included and imported', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Velg øvelse: Mystery Machine Press' }));
    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'Squat');
    await fireEvent.press(screen.getByRole('button', { name: 'Squat (Barbell)' }));

    expect(screen.getByText('Kobles til Squat (Barbell)')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Importer 3 økter' }));
    expect(await screen.findByText('Importerte 3 økter, 16 sett')).toBeTruthy();
    expect(listFinishedWorkoutIds(db, USER)).toHaveLength(3);
  });

  it('#301 Given an exercise I have linked, when I pull the screen down, then I am asked before the link is lost', async () => {
    const onUnsavedChange = jest.fn();
    const cancelRef = createRef<GuardedCancel | null>();
    await show(SAMPLE, { onUnsavedChange, cancelRef });
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Velg øvelse: Mystery Machine Press' }));
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'Squat');
    await fireEvent.press(screen.getByRole('button', { name: 'Squat (Barbell)' }));
    expect(onUnsavedChange).toHaveBeenLastCalledWith(true);

    const pull = jest.fn();
    await act(async () => cancelRef.current!(pull));
    expect(pull).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(pull).toHaveBeenCalledTimes(1);
  });

  it('#27 Given an unknown exercise with kg and reps, when I search for a duration exercise, then it is not offered', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Velg øvelse: Mystery Machine Press' }));
    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'Plank');

    expect(screen.queryByRole('button', { name: 'Plank' })).toBeNull();
    expect(screen.getByText('Ingen treff som passer til settene i filen')).toBeTruthy();
  });

  it('Given an unknown name without matches, when I open the search, then it is empty and shows exercises to choose', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Velg øvelse: Mystery Machine Press' }));

    expect(screen.getByLabelText('Søk i øvelser').props.value).toBe('');
    expect(screen.queryByText('Ingen treff som passer til settene i filen')).toBeNull();
  });

  it('Given an unknown name with matches, when I open the search, then it starts with that name', async () => {
    await show(SAMPLE.replaceAll('Mystery Machine Press', 'Squat (Mystery)'));
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Velg øvelse: Squat (Mystery)' }));

    expect(screen.getByLabelText('Søk i øvelser').props.value).toBe('Squat');
    expect(screen.getByRole('button', { name: 'Squat (Barbell)' })).toBeTruthy();
  });

  it('Given an imported file, when I choose it again, then nothing new is offered', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Importer 2 økter' }));
    await screen.findByText('Importerte 2 økter, 10 sett');

    await show();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Velg fil' }).at(-1)!);
    expect(await screen.findByText('2 økter fra filen finnes allerede og hoppes over.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Importer 0 økter' })).toBeDisabled();
  });

  it('Given a file with a negative weight and a too long title, when I choose it, then I see what is skipped and shortened', async () => {
    const title = 'x'.repeat(201);
    const text = [
      'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps',
      `${title},"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Bench Press (Barbell),0,normal,-5,5`,
      `${title},"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Bench Press (Barbell),1,normal,80,5`,
    ].join('\n');
    await show(text);
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));

    expect(await screen.findByText(/1 sett hoppet over \(negativt eller for stort tall\)/)).toBeTruthy();
    expect(screen.getByText(/tittelen er forkortet til 200 tegn/)).toBeTruthy();
  });

  it('Given the local database fails while the preview is made, when I choose a file, then I see the error code and can choose again', async () => {
    db.run(sql`ALTER TABLE exercises RENAME TO exercises_broken`);
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));

    expect(await screen.findByText(/Noe gikk galt \(SP-IMPORT-004\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Velg fil' })).toBeEnabled();
  });

  it('#60 Given a measurements file, when I choose and import it, then I see the days, and choosing it again imports nothing', async () => {
    const text = 'date,weight_kg,waist_cm\n"1 Dec 2026, 07:30",80,\n"2 Dec 2026, 07:30",79.5,82\n"3 Dec 2026, 07:30",,';
    await show(text);
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));

    expect(await screen.findByText('2 nye dager med kroppsmål')).toBeTruthy();
    expect(screen.getByText('• 1 rad uten mål')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Importer 2 dager med kroppsmål' }));
    expect(await screen.findByText('Importerte 2 nye dager med kroppsmål')).toBeTruthy();

    await show(text);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Velg fil' }).at(-1)!);
    expect(await screen.findByText('2 dager fra filen finnes allerede og hoppes over.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Importer 0 dager med kroppsmål' })).toBeDisabled();
  });

  const twice = [
    'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps',
    'Push,"2 Nov 2026, 10:00","2 Nov 2026, 11:00",Bench Press (Barbell),0,normal,80,5',
    'Push,"9 Nov 2026, 10:00","9 Nov 2026, 11:00",Bench Press (Barbell),0,normal,85,5',
    'Legs,"10 Nov 2026, 10:00","10 Nov 2026, 11:00",Squat (Barbell),0,normal,100,5',
  ].join('\n');

  const importAll = async (name = 'Importer 3 økter') => {
    await fireEvent.press(screen.getByRole('button', { name: 'Velg fil' }));
    await fireEvent.press(await screen.findByRole('button', { name }));
  };

  it('#177 Given an import, when it is done, then I see workouts, records, the first date and a timeline', async () => {
    await show(twice);
    await importAll();

    expect(await screen.findByText(/^3 økter · 1 rekord · fra 2\. nov\. 2026$/)).toBeTruthy();
    expect(screen.getByText(/Første økt: Push/)).toBeTruthy();
    expect(screen.getByText(/Rekord i Bench Press \(Barbell\): 85 kg × 5/)).toBeTruthy();
  });

  it('#373 Given a light set with more reps than before, when the import is done, then the record says it is the most reps at that weight', async () => {
    await show(
      [
        'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps',
        'Push,"2 Nov 2026, 10:00","2 Nov 2026, 11:00",Bench Press (Barbell),0,warmup,40,8',
        'Push,"2 Nov 2026, 10:00","2 Nov 2026, 11:00",Bench Press (Barbell),1,normal,85,5',
        'Push,"9 Nov 2026, 10:00","9 Nov 2026, 11:00",Bench Press (Barbell),0,warmup,40,10',
      ].join('\n'),
    );
    await importAll('Importer 2 økter');

    expect(await screen.findByText(/Rekord i Bench Press \(Barbell\): flest reps på 40 kg \(10\)/)).toBeTruthy();
  });

  it('#177 Given a workout done twice, when I press it, then a routine is made from the newest one', async () => {
    await show(twice);
    await importAll();
    await fireEvent.press(await screen.findByRole('button', { name: 'Lag rutine av Push' }));

    const newest = listFinishedWorkoutIds(db, USER)
      .map((id) => getWorkout(db, id)!)
      .filter((w) => w.title === 'Push')
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0]!;
    expect(onMakeRoutine).toHaveBeenCalledWith(newest.id);
    expect(screen.queryByRole('button', { name: 'Lag rutine av Legs' })).toBeNull();
  });

  it('#177 Given a routine with the same name, when the import is done, then it is not suggested', async () => {
    saveRoutine(deps, USER, { name: 'push', exercises: [{ exerciseId: TEST_BENCH_ID, targetSets: 3 }] });
    await show(twice);
    await importAll();

    expect(await screen.findByText('Høydepunkter')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lag rutine av Push' })).toBeNull();
  });

  it('#177 Given some workouts were imported before, when the rest are imported, then the result says what was left out', async () => {
    await show(twice.split('\n').slice(0, 2).join('\n'));
    await importAll('Importer 1 økt');
    await show(twice);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Velg fil' }).at(-1)!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Importer 2 økter' }));

    expect(await screen.findByText('1 økt fra filen finnes allerede og hoppes over.')).toBeTruthy();
  });

  it('#177 Given more than 50 workouts in the file, when imported, then the highlights cover all of them', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => {
      const day = `${(i % 28) + 1} ${['Jan', 'Feb', 'Mar'][Math.floor(i / 28)]} 2026`;
      return `Push,"${day}, 10:00","${day}, 11:00",Bench Press (Barbell),0,normal,80,5`;
    });
    await show([twice.split('\n')[0], ...rows].join('\n'));
    await importAll('Importer 60 økter');

    expect(await screen.findByText(/^60 økter · 0 rekorder · fra 1\. jan\. 2026$/)).toBeTruthy();
    expect(screen.getByText(/Økt nummer 50/)).toBeTruthy();
    expect(screen.getByText('60 ganger')).toBeTruthy();
  });

  it('#177 Given an earlier workout in the app, when a newer file is imported, then none of it is called the first workout', async () => {
    await show(twice.split('\n').slice(0, 2).join('\n'));
    await importAll('Importer 1 økt');
    await show(twice);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Velg fil' }).at(-1)!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Importer 2 økter' }));
    await screen.findByText('1 økt fra filen finnes allerede og hoppes over.');

    expect(screen.queryByText(/Første økt/)).toBeNull();
  });
});
