import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { RoutineList, type RoutineView } from '@/modules/routines';
import { TEMPLATE_TEST_LIBRARY } from '@/test/templateLibrary';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const PUSH: RoutineView = {
  id: 'r1',
  name: 'Push',
  templateDayId: null,
  exercises: [{ id: 'e1', exerciseId: 'x1', name: 'Benkpress', type: 'weight_reps', artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null }, position: 0, targetSets: 3 }],
};

describe('routine card', () => {
  it('Given the routine card, when I tap the start button, then the workout starts directly; when I tap the rest of the card, then the preview opens', async () => {
    const onOpen = jest.fn();
    const onStart = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList routines={[PUSH]} onOpen={onOpen} onStart={onStart} onNew={jest.fn()} />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Start Push' }));
    expect(onStart).toHaveBeenCalledWith('r1');
    expect(onOpen).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Push'));
    expect(onOpen).toHaveBeenCalledWith('r1');
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('Given the routine list, when tapping the thumb-friendly New routine button, then onNew is called', async () => {
    const onNew = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList routines={[PUSH]} onOpen={jest.fn()} onStart={jest.fn()} onNew={onNew} />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('routine-new-button'));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('Given the routine card, when I press and hold it, then it scales to 0.97 and back through PressableScale', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList routines={[PUSH]} onOpen={jest.fn()} onStart={jest.fn()} onNew={jest.fn()} />
      </I18nextProvider>,
    );
    const card = () => screen.getByTestId('routine-card-r1');
    const scale = () => {
      const style = StyleSheet.flatten(card().props.style);
      const transform = style?.transform;
      return Array.isArray(transform) && typeof transform[0] === 'object' ? transform[0].scale : undefined;
    };

    expect(scale()).toBe(1);
    await fireEvent(card(), 'pressIn');
    expect(scale()).toBe(0.97);
    await fireEvent(card(), 'pressOut');
    expect(scale()).toBe(1);
  });

  it('Given the routine card, then a screen reader announces the whole card as a button', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList routines={[PUSH]} onOpen={jest.fn()} onStart={jest.fn()} onNew={jest.fn()} />
      </I18nextProvider>,
    );

    expect(screen.getByTestId('routine-card-r1').props.accessibilityRole).toBe('button');
  });

  it('Given no routines, when rendered, then EmptyState shows and tapping its button calls onNew', async () => {
    const onNew = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList routines={[]} onOpen={jest.fn()} onStart={jest.fn()} onNew={onNew} />
      </I18nextProvider>,
    );

    expect(screen.getByTestId('routines-empty-state')).toBeTruthy();
    expect(screen.getByText('Ingen rutiner ennå')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Lag din første rutine' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('Given ready-made programs, when the list renders with a copy handler, then Ferdiglagde shows both programs and copying Push passes the Push day', async () => {
    const onCopyTemplate = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList
          routines={[]}
          onOpen={jest.fn()}
          onStart={jest.fn()}
          onNew={jest.fn()}
          onCopyTemplate={onCopyTemplate}
          templateLibrary={TEMPLATE_TEST_LIBRARY}
        />
      </I18nextProvider>,
    );

    expect(screen.getByText('Ferdiglagde')).toBeTruthy();
    expect(screen.getByText('Push/Pull/Legs')).toBeTruthy();
    expect(screen.getByText('Upper/Lower')).toBeTruthy();
    expect(screen.getAllByText('Kopier til mine rutiner')).toHaveLength(5);

    await fireEvent.press(screen.getByTestId('routine-template-copy-push'));
    expect(onCopyTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 'push' }), 'Push');
  });

  it('Given Push is already among my routines, when the list renders, then its copy button reads Lagt til, is disabled and does not copy again', async () => {
    const onCopyTemplate = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutineList
          routines={[{ ...PUSH, name: 'push ' }]}
          onOpen={jest.fn()}
          onStart={jest.fn()}
          onNew={jest.fn()}
          onCopyTemplate={onCopyTemplate}
          templateLibrary={TEMPLATE_TEST_LIBRARY}
        />
      </I18nextProvider>,
    );

    const button = screen.getByTestId('routine-template-copy-push');
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getAllByText('Lagt til i mine rutiner ✓')).toHaveLength(1);
    expect(screen.getAllByText('Kopier til mine rutiner')).toHaveLength(4);
    await fireEvent.press(button);
    expect(onCopyTemplate).not.toHaveBeenCalled();
  });

  it('Given a template day, when I double-tap copy before the new routine shows up, then it is copied once, and after deleting the routine it can be copied again', async () => {
    const onCopyTemplate = jest.fn(() => true);
    const list = (routines: RoutineView[]) => (
      <I18nextProvider i18n={i18n}>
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
    const view = await render(list([]));

    await fireEvent.press(screen.getByTestId('routine-template-copy-legs'));
    await fireEvent.press(screen.getByTestId('routine-template-copy-legs'));
    expect(onCopyTemplate).toHaveBeenCalledTimes(1);

    await view.rerender(list([{ ...PUSH, id: 'r-legs', name: 'Legs' }]));
    expect(screen.getByText('Lagt til i mine rutiner ✓')).toBeTruthy();

    await view.rerender(list([]));
    await fireEvent.press(screen.getByTestId('routine-template-copy-legs'));
    expect(onCopyTemplate).toHaveBeenCalledTimes(2);
  });
});
