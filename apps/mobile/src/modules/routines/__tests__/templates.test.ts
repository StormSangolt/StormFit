import { BUNDLED_EXERCISES, listLibraryEntries, seedExerciseLibrary } from '@/modules/exercises';
import {
  availableTemplates,
  isTemplateDayAdded,
  listRoutines,
  ROUTINE_ERRORS,
  ROUTINE_TEMPLATES,
  saveRoutine,
  type RoutineTemplateDay,
  type TemplateDayId,
  type TemplateProgramId,
  templateToRoutineDraft,
} from '@/modules/routines';
import { createTestDb } from '@/test/createTestDb';
import { TEMPLATE_TEST_LIBRARY } from '@/test/templateLibrary';

const USER = '00000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-15T12:00:00.000Z');

const library = TEMPLATE_TEST_LIBRARY;
const PUSH_IDS = ['79D0BB3A', '07B38369', '9237BAD1', 'DE68C825', '93A552C6'];
const byHevyId = (id: string) => library.find((exercise) => exercise.id === id)!;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function templateDay(programId: TemplateProgramId, dayId: TemplateDayId): RoutineTemplateDay {
  const day = ROUTINE_TEMPLATES.find((program) => program.id === programId)?.days.find((d) => d.id === dayId);
  if (!day) throw new Error(`Missing template day ${programId}/${dayId}`);
  return day;
}

describe('34 ready-made programs', () => {
  test('Given a library with every template exercise, when listing available programs, then both programs are shown', () => {
    expect(availableTemplates(library).map((program) => program.id)).toEqual(['pushPullLegs', 'upperLower']);
  });

  test('Given only the neutral starter list (no local Hevy catalog), when listing available programs, then none are shown and nothing throws', () => {
    expect(availableTemplates(BUNDLED_EXERCISES)).toEqual([]);
  });

  test('Given the library was fetched to the phone (#365), when listing available programs, then both are shown', async () => {
    const db = await createTestDb();
    seedExerciseLibrary(db, BUNDLED_EXERCISES);
    expect(availableTemplates(listLibraryEntries(db))).toEqual([]);
    seedExerciseLibrary(db, library);
    expect(availableTemplates(listLibraryEntries(db)).map((program) => program.id)).toEqual(['pushPullLegs', 'upperLower']);
  });

  test('Given a library missing one Push exercise, when listing available programs, then only Upper/Lower is shown', () => {
    const withoutPushExercise = library.filter((exercise) => exercise.id !== '9237BAD1');
    expect(availableTemplates(withoutPushExercise).map((program) => program.id)).toEqual(['upperLower']);
  });

  test('Given the Push template day, when templateToRoutineDraft is called, then the draft has Push exercises and sets and a fresh copy each time', () => {
    const push = templateDay('pushPullLegs', 'push');
    const first = templateToRoutineDraft(push, 'Push', library);
    const second = templateToRoutineDraft(push, 'Push', library);

    expect(first).toEqual({
      name: 'Push',
      templateDayId: 'push',
      exercises: PUSH_IDS.map((id) => ({ exerciseId: byHevyId(id).uuid, targetSets: 3 })),
    });
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.exercises).not.toBe(first.exercises);
  });

  test('Given a fresh database with the bundled library, when Push is copied twice, then the second copy is refused by name (#74) and one ordinary routine exists with the template exercises and the template is unchanged', async () => {
    const db = await createTestDb();
    seedExerciseLibrary(db, library);
    const deps = { db, now: () => T0, newId: sequentialIds() };
    const push = templateDay('pushPullLegs', 'push');
    const before = JSON.stringify(ROUTINE_TEMPLATES);

    const first = saveRoutine(deps, USER, templateToRoutineDraft(push, 'Push', library));
    const second = saveRoutine(deps, USER, templateToRoutineDraft(push, 'Push', library));
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, code: ROUTINE_ERRORS.nameTaken.code });
    const routines = listRoutines(db, USER);
    expect(routines.map((routine) => routine.name)).toEqual(['Push']);
    const expected = PUSH_IDS.map((id) => [byHevyId(id).title, 3]);
    expect(routines[0]!.exercises.map((exercise) => [exercise.name, exercise.targetSets])).toEqual(expected);
    expect(JSON.stringify(ROUTINE_TEMPLATES)).toBe(before);
  });

  test('Given routine names, when checking a template day, then it counts as added only when a routine has the same name ignoring case and spaces', () => {
    const own = (name: string) => ({ name, templateDayId: null });
    expect(isTemplateDayAdded([own('Upper'), own(' push ')], { id: 'push', name: 'Push' })).toBe(true);
    expect(isTemplateDayAdded([own('Push A'), own('Pull')], { id: 'push', name: 'Push' })).toBe(false);
    expect(isTemplateDayAdded([], { id: 'legs', name: 'Legs' })).toBe(false);
  });
});
