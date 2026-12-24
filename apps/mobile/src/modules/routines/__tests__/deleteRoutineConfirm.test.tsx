import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { RoutineEditorScreen } from '@/modules/routines';

const USER = '00000000-0000-4000-8000-000000000001';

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

function renderEditor(onDelete: () => void) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <RoutineEditorScreen
          routine={{ id: 'r1', name: 'Push', templateDayId: null, exercises: [] }}
          db={{} as AppDb}
          userId={USER}
          exerciseDetails={() => new Map()}
          onSave={() => ok('r1')}
          onDelete={onDelete}
          onClose={jest.fn()}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

// The routine editor is a native modal route (presentation: 'modal'). On iOS a Modal rendered by the root
// ConfirmDialogHost cannot be presented on top of it, so the editor must render its own dialog. No host is mounted here.
describe('Routine delete confirmation inside the modal editor (#166)', () => {
  test('Given the routine editor without a root dialog host, when I press delete, then the editor itself shows the confirmation and deletes only after I confirm', async () => {
    const onDelete = jest.fn();
    await renderEditor(onDelete);

    await fireEvent.press(screen.getByText('Slett rutine'));
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  test('Given the delete confirmation, when I cancel, then the routine is kept and the dialog closes', async () => {
    const onDelete = jest.fn();
    await renderEditor(onDelete);

    await fireEvent.press(screen.getByText('Slett rutine'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });
});
