import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { fontFor } from '@/lib/fonts';
import { ACCENT_NAMES, createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { radius, resolveTheme, TOUCH_TARGET, typography } from '@/lib/theme';
import { Button, Chip, ListRow, ScreenHeader } from '@/lib/ui';

const noop = () => {};
const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown>;
const styleOf = (testID: string) => flat(screen.getByTestId(testID).props.style);
const textStyle = (text: string) => flat(screen.getByText(text).props.style);
const parentStyle = (testID: string) => flat(screen.getByTestId(testID).parent?.props.style);

/** How a text size is drawn: the font file carries the weight. */
const drawn = (type: { fontSize: number; fontWeight: string; fontFamily?: string }) =>
  type.fontFamily ? type : { ...type, fontFamily: fontFor(type.fontWeight, type.fontSize), fontWeight: 'normal' };

const themes = (['light', 'dark'] as const).flatMap((mode) => ACCENT_NAMES.map((accent) => [mode, accent] as const));

describe('UI building blocks (#224)', () => {
  test.each(themes)(
    'Given %s theme and the %s accent, when the building blocks show, then colors, sizes and corners come from the theme',
    async (themeMode, accent) => {
      const store = createPreferencesStore({ getItemSync: () => null, setItemSync: noop });
      store.set({ themeMode, accent });
      const { colors } = resolveTheme(themeMode, null, accent);

      await render(
        <PreferencesProvider store={store}>
          <ScreenHeader title="Velg øvelser" left={<Button label="Avbryt" variant="text" size="small" onPress={noop} />} />
          <Button testID="button" label="Legg til" onPress={noop} />
          <Chip testID="on" label="Bryst" selected onPress={noop} />
          <Chip testID="off" label="Utstyr" selected={false} onPress={noop} />
          <ListRow testID="row" title="Benkpress" subtitle="Bryst · Stang" selected onPress={noop} />
        </PreferencesProvider>,
      );

      expect(textStyle('Velg øvelser')).toMatchObject({ ...drawn(typography.heading), color: colors.text });
      expect(textStyle('Avbryt')).toMatchObject({ fontSize: typography.label.fontSize, color: colors.primary });
      expect(styleOf('button')).toMatchObject({ backgroundColor: colors.primary, borderRadius: radius.md });
      expect(textStyle('Legg til')).toMatchObject({ fontSize: typography.body.fontSize, color: colors.onPrimary });
      expect(parentStyle('on')).toMatchObject({ backgroundColor: colors.primarySoft, borderColor: colors.primary, borderRadius: radius.pill });
      expect(textStyle('Bryst')).toMatchObject({ ...drawn(typography.label), color: colors.onPrimarySoft });
      expect(parentStyle('off')).toMatchObject({ backgroundColor: colors.surface, borderColor: 'transparent' });
      expect(parentStyle('row')).toMatchObject({ backgroundColor: colors.primarySoft });
      expect(textStyle('Benkpress')).toMatchObject({ fontSize: typography.body.fontSize, color: colors.text });
      expect(textStyle('Bryst · Stang')).toMatchObject({ ...drawn(typography.caption), color: colors.textMuted });
    },
  );

  test('Given a button, chip or row, then the press area is at least 44 px and screen readers get role and selected state', async () => {
    await render(
      <>
        <Button testID="large" label="Lagre" onPress={noop} />
        <Button testID="small" label="Ny" variant="text" size="small" onPress={noop} />
        <Chip testID="chip" label="Bryst" selected onPress={noop} opensMenu onClear={noop} clearLabel="Fjern Bryst" />
        <ListRow testID="row" title="Benkpress" selected={false} onPress={noop} />
        <ListRow testID="radio" title="Rygg" role="radio" selected onPress={noop} />
      </>,
    );

    for (const id of ['large', 'small', 'chip', 'chip-clear', 'row', 'radio']) {
      expect(styleOf(id).minHeight).toBeGreaterThanOrEqual(TOUCH_TARGET);
    }
    expect(styleOf('small').minWidth).toBe(TOUCH_TARGET);
    expect(styleOf('chip-clear').width).toBe(TOUCH_TARGET);
    expect(screen.getByRole('button', { name: 'Lagre' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bryst', selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Benkpress', selected: false })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Rygg', checked: true })).toBeTruthy();
  });

  test('Given a chosen filter, when I press the chip and then its ×, then the list opens and the filter is cleared separately', async () => {
    const onPress = jest.fn();
    const onClear = jest.fn();
    await render(<Chip label="Bryst" selected onPress={onPress} opensMenu onClear={onClear} clearLabel="Fjern Bryst" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Bryst' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Fjern Bryst' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('Given a row with a button of its own, when I press that button, then the row is not pressed', async () => {
    const onRow = jest.fn();
    const onInfo = jest.fn();
    await render(
      <ListRow
        testID="row"
        title="Benkpress"
        onPress={onRow}
        trailing={<Text>1</Text>}
        accessory={<Button label="Info" variant="text" size="small" onPress={onInfo} />}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Info' }));
    expect(onInfo).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();
  });

  test('Given a disabled button or row, when I press it, then nothing happens and screen readers are told', async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Button label="Lagre" disabled onPress={onPress} />
        <ListRow testID="row" title="Kabelflies" disabled onPress={onPress} />
      </>,
    );

    await fireEvent.press(screen.getByText('Lagre'));
    await fireEvent.press(screen.getByTestId('row'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Lagre', disabled: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kabelflies', disabled: true })).toBeTruthy();
  });

  test('Given a screen to go back from, when I press the arrow, then it goes back and the name is the heading', async () => {
    const onBack = jest.fn();
    await render(<ScreenHeader title="Kalender" onBack={onBack} backTestID="back" />);

    await fireEvent.press(screen.getByTestId('back'));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('header', { name: 'Kalender' })).toBeTruthy();
  });
});
