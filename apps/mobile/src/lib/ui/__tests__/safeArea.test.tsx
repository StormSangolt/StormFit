import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { ModalSafeArea, ScreenSafeArea, useSheetInsets } from '@/lib/ui';

function Probe() {
  const { top, bottom } = useSheetInsets();
  return <Text testID="insets">{`${top}/${bottom}`}</Text>;
}

describe('Room for the notch and home indicator in sheets (#301)', () => {
  let platform: jest.ReplaceProperty<typeof Platform.OS> | undefined;
  afterEach(() => platform?.restore());

  it.each([
    ['ios', '59/34'],
    ['android', '0/0'],
  ] as const)('Given %s, when a sheet opens, then it gets the insets %s', async (os, expected) => {
    platform = jest.replaceProperty(Platform, 'OS', os);
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 59, right: 0, bottom: 34, left: 0 }}>
        <Probe />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId('insets').props.children).toBe(expected);
  });
});

describe('Room for the status bar and navigation bar on a screen', () => {
  let platform: jest.ReplaceProperty<typeof Platform.OS> | undefined;
  afterEach(() => platform?.restore());

  const paddingOnAndroid = async (edges: ('top' | 'bottom')[], style: object) => {
    platform = jest.replaceProperty(Platform, 'OS', 'android');
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 54, right: 0, bottom: 24, left: 0 }}>
        <ScreenSafeArea edges={edges} style={style}>
          <Text testID="content">Hei</Text>
        </ScreenSafeArea>
      </SafeAreaInsetsContext.Provider>,
    );
    const { paddingTop, paddingBottom } = StyleSheet.flatten(screen.getByTestId('content').parent!.props.style);
    return [paddingTop, paddingBottom];
  };

  it('Given Android, when a screen is drawn the first time, then its content is already below the status bar', async () => {
    expect(await paddingOnAndroid(['top', 'bottom'], { flex: 1 })).toEqual([54, 24]);
  });

  it('Given Android, when a screen is shown in a modal, then the insets of the root window are not added there', async () => {
    platform = jest.replaceProperty(Platform, 'OS', 'android');
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 54, right: 0, bottom: 24, left: 0 }}>
        <ModalSafeArea>
          <ScreenSafeArea edges={['top', 'bottom']} style={{ flex: 1 }}>
            <Text testID="content">Hei</Text>
          </ScreenSafeArea>
        </ModalSafeArea>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('content').parent!.props.style).paddingTop).toBeUndefined();
  });

  it('Given a screen with its own padding and only the top edge, when it is drawn on Android, then the inset is added at the top only', async () => {
    expect(await paddingOnAndroid(['top'], { padding: 20, paddingBottom: 0 })).toEqual([74, 0]);
  });
});
