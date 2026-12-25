import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useSheetInsets } from '@/lib/ui';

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
