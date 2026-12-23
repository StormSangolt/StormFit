import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { RoutineList, RoutinePreviewScreen, type RoutineView } from '@/modules/routines';
import { TEMPLATE_TEST_LIBRARY } from '@/test/templateLibrary';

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

const COPIED: RoutineView = { id: 'r1', name: 'Press', templateDayId: 'push', exercises: [] };
const OWN: RoutineView = { id: 'r2', name: 'Mine', templateDayId: null, exercises: [] };

const list = (routines: RoutineView[], lng: 'nb' | 'en' = 'nb', onCopyTemplate = jest.fn()) => (
  <I18nextProvider i18n={i18nFor(lng)}>
    <RoutineList
      routines={routines}
      onOpen={jest.fn()}
      onStart={jest.fn()}
      onNew={jest.fn()}
      onCopyTemplate={onCopyTemplate}
      templateLibrary={TEMPLATE_TEST_LIBRARY}
    />
  </I18nextProvider>
);

const preview = (routine: RoutineView, lng: 'nb' | 'en') => (
  <I18nextProvider i18n={i18nFor(lng)}>
    <RoutinePreviewScreen routine={routine} onStart={jest.fn()} onEdit={jest.fn()} onClose={jest.fn()} />
  </I18nextProvider>
);

describe('75 the ready-made mark', () => {
  it.each([
    ['nb', 'Ferdiglaget'],
    ['en', 'Ready-made'],
  ] as const)('Given a copied routine and my own in %s, then only the copied one has the mark «%s» on its card and in the preview', async (lng, badge) => {
    const cards = await render(list([OWN, COPIED], lng));
    // The English section title is the same word.
    const marks = lng === 'en' ? 2 : 1;
    expect(screen.getAllByText(badge)).toHaveLength(marks);
    await cards.rerender(list([OWN], lng));
    expect(screen.queryAllByText(badge)).toHaveLength(marks - 1);
    await cards.unmount();

    const shown = await render(preview(COPIED, lng));
    expect(screen.getByText(badge)).toBeTruthy();
    await shown.rerender(preview(OWN, lng));
    expect(screen.queryByText(badge)).toBeNull();
  });

  it('Given a renamed copy of Push, then its copy button is grey and does nothing; when the routine is deleted, then Push can be copied again', async () => {
    const onCopyTemplate = jest.fn();
    const view = await render(list([COPIED], 'nb', onCopyTemplate));
    const button = () => screen.getByTestId('routine-template-copy-push');
    expect(button().props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getAllByText('Lagt til i mine rutiner ✓')).toHaveLength(1);
    await fireEvent.press(button());
    expect(onCopyTemplate).not.toHaveBeenCalled();

    await view.rerender(list([], 'nb', onCopyTemplate));
    await fireEvent.press(button());
    expect(onCopyTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 'push' }), 'Push');
  });
});
