import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { defaultNS, resources } from '@/i18n/resources';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  addMissingRoutines,
  deleteRoutines,
  listRoutines,
  type RepositoryDeps,
  RoutineList,
  ROUTINE_TEMPLATES,
  type RoutineView,
  saveRoutine,
  templateToRoutineDraft,
} from '@/modules/routines';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { TEMPLATE_TEST_LIBRARY as library } from '@/test/templateLibrary';

const USER = '00000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-22T12:00:00.000Z');

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const ppl = ROUTINE_TEMPLATES[0]!;
const drafts = ppl.days.map((day, i) => templateToRoutineDraft(day, ['Push', 'Pull', 'Legs'][i]!, library));

/** Ids that sort backwards, so the order cannot come from the id tie-break. */
function descendingIds(): () => string {
  let n = 1000;
  return () => `00000000-0000-4000-8000-${String(--n).padStart(12, '0')}`;
}

describe('110 add a whole program', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, library);
    deps = { db, now: () => T0, newId: descendingIds() };
  });

  const names = () => listRoutines(db, USER).map((r) => r.name);
  const add = () => {
    const result = addMissingRoutines(deps, USER, drafts);
    if (!result.ok) throw new Error(result.code);
    return result.value;
  };

  it('Given the ready-made routines, when I add the whole program, then every day becomes its own routine in order', () => {
    expect(add()).toHaveLength(3);
    expect(names()).toEqual(['Push', 'Pull', 'Legs']);
  });

  it('Given some days are already added, when I add the program, then only the missing ones are added', () => {
    saveRoutine(deps, USER, { ...drafts[1]!, name: ' pull ' });
    expect(add()).toHaveLength(2);
    expect(names().sort()).toEqual(['Legs', 'Push', 'pull']);
  });

  it('Given I am offline, when I add the program twice, then it is queued in the outbox once and there are no duplicates', () => {
    add();
    const queued = readOutbox(db).length;
    expect(add()).toEqual([]);
    expect(names()).toEqual(['Push', 'Pull', 'Legs']);
    expect(readOutbox(db)).toHaveLength(queued);
  });

  it('Given one day cannot be saved, when I add the program, then nothing is saved', () => {
    const result = addMissingRoutines(deps, USER, [drafts[0]!, { name: 'Pull', exercises: [] }]);
    expect(result.ok).toBe(false);
    expect(names()).toEqual([]);
    expect(readOutbox(db)).toEqual([]);
  });

  it('Given I just added the program, when I undo, then only the routines it added are deleted', () => {
    saveRoutine(deps, USER, drafts[0]!);
    const ids = add();
    expect(deleteRoutines(deps, USER, ids).ok).toBe(true);
    expect(names()).toEqual(['Push']);
    expect(deleteRoutines(deps, USER, ids).ok).toBe(true);
  });
});

describe('110 the program button', () => {
  const routine = (name: string): RoutineView => ({ id: name, name, templateDayId: null, exercises: [] });
  const list = (routines: RoutineView[], onAddProgram: jest.Mock) => (
    <I18nextProvider i18n={i18n}>
      <RoutineList
        routines={routines}
        onOpen={jest.fn()}
        onStart={jest.fn()}
        onNew={jest.fn()}
        onCopyTemplate={jest.fn()}
        onAddProgram={onAddProgram}
        templateLibrary={library}
      />
    </I18nextProvider>
  );
  const button = () => screen.getByTestId('routine-template-add-program-pushPullLegs');

  it('Given Push is added, when I double-tap the program button, then the missing days are passed once', async () => {
    const onAddProgram = jest.fn(() => true);
    await render(list([routine('Push')], onAddProgram));
    await fireEvent.press(button());
    await fireEvent.press(button());
    expect(onAddProgram.mock.calls).toEqual([
      [[expect.objectContaining({ name: 'Pull' }), expect.objectContaining({ name: 'Legs' })]],
    ]);
  });

  it('Given all days are added, then the button is disabled and says the program is added', async () => {
    const onAddProgram = jest.fn();
    await render(list(['Push', 'Pull', 'Legs'].map(routine), onAddProgram));
    expect(button().props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getByText('Programmet er lagt til ✓')).toBeTruthy();
    await fireEvent.press(button());
    expect(onAddProgram).not.toHaveBeenCalled();
  });
});
