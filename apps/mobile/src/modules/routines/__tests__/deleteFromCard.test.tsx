import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { RoutineEditorScreen, RoutineList, type RoutineView } from '@/modules/routines';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const exercise = (n: number): RoutineView['exercises'][number] => ({
  id: `e${n}`,
  exerciseId: `x${n}`,
  name: `Øvelse ${n}`,
  type: 'weight_reps',
  artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
  position: n,
  targetSets: 3,
});

const PUSH: RoutineView = { id: 'r1', name: 'Push', templateDayId: null, exercises: [exercise(0)] };

async function renderList() {
  const onEdit = jest.fn();
  const onDelete = jest.fn();
  const onOpen = jest.fn();
  await render(
    <I18nextProvider i18n={i18n}>
      <RoutineList
        routines={[PUSH]}
        onOpen={onOpen}
        onStart={jest.fn()}
        onNew={jest.fn()}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </I18nextProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Valg for Push' }));
  return { onEdit, onDelete, onOpen };
}

describe('Routine card menu (#76)', () => {
  test('Given the routine card menu, when I choose Rediger, then the editor opens and the menu closes', async () => {
    const { onEdit, onDelete, onOpen } = await renderList();

    await fireEvent.press(screen.getByTestId('routine-menu-edit'));

    expect(onEdit).toHaveBeenCalledWith('r1');
    expect(onDelete).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('routine-menu')).toBeNull();
  });

  test('Given the routine card menu, when I choose Slett, then the routine is deleted only after I confirm', async () => {
    const { onDelete } = await renderList();

    await fireEvent.press(screen.getByTestId('routine-menu-delete'));
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onDelete).toHaveBeenCalledWith('r1');
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  test('Given the delete confirmation from the card, when I cancel, then the routine is kept', async () => {
    const { onDelete } = await renderList();

    await fireEvent.press(screen.getByTestId('routine-menu-delete'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });
});

const memory: KeyValueStore = { getItemSync: () => null, setItemSync: () => {} };

describe('Routine editor with many exercises (#76)', () => {
  test('Given a routine with many exercises, when the editor opens, then delete can be pressed without scrolling', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memory)}>
          <RoutineEditorScreen
            routine={{ ...PUSH, exercises: Array.from({ length: 30 }, (_, n) => exercise(n)) }}
            db={{} as AppDb}
            exerciseDetails={() => new Map()}
            onSave={() => ok('r1')}
            onDelete={jest.fn()}
            onClose={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Slett rutine' }));

    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
  });
});
