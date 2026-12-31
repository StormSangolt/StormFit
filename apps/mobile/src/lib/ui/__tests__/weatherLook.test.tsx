import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { StyleSheet } from 'react-native';
import * as GestureHandler from 'react-native-gesture-handler';

import { SegmentedControl, TabMenu, Text } from '@/lib/ui';

const style = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);

describe('Text', () => {
  test('Given a weight and size, then the font file that has them is used', async () => {
    await render(
      <>
        <Text>vanlig</Text>
        <Text style={{ fontWeight: '600' }}>halvfet</Text>
        <Text style={{ fontWeight: '700', fontSize: 16 }}>fet</Text>
        <Text style={{ fontWeight: '700', fontSize: 28 }}>tittel</Text>
      </>,
    );
    expect(['vanlig', 'halvfet', 'fet', 'tittel'].map((text) => style(text).fontFamily)).toEqual([
      'Archivo-Regular',
      'Archivo-SemiBold',
      'Archivo-Bold',
      'Archivo-Wide',
    ]);
  });

  test('Given text inside text without a weight, then it keeps the font around it', async () => {
    await render(<Text style={{ fontWeight: '700' }}>ute<Text>inne</Text></Text>);
    expect(style('inne')?.fontFamily).toBeUndefined();
  });
});

describe('SegmentedControl', () => {
  const options = [
    { value: 'a', label: 'Volum' },
    { value: 'b', label: 'Sett' },
    { value: 'c', label: 'Tid' },
  ] as const;

  test('Given a finger that slides over the choices, then each is chosen once as it is passed', async () => {
    const pan = GestureHandler.usePanGesture as jest.Mock;
    const onChange = jest.fn();
    await render(<SegmentedControl testID="control" options={options} value="a" onChange={onChange} />);
    await act(async () => {
      fireEvent(screen.getByTestId('control'), 'layout', { nativeEvent: { layout: { width: 306, height: 44 } } });
    });
    const gesture = pan.mock.calls.at(-1)![0];
    await act(async () => {
      gesture.onActivate({});
      for (const x of [40, 90, 140, 160, 260, 900]) gesture.onUpdate({ x });
      gesture.onDeactivate({});
    });
    expect(onChange.mock.calls).toEqual([['b'], ['c']]);
  });

  test('Given a tap, then that choice is picked and read as selected', async () => {
    const onChange = jest.fn();
    await render(<SegmentedControl options={options} value="b" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Sett', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Tid'));
    expect(onChange).toHaveBeenCalledWith('c');
  });
});

describe('TabMenu', () => {
  const menu = (emit: jest.Mock, navigateToTab: jest.Mock) =>
    ({
      state: { index: 0, routes: [{ key: 'h', name: 'index' }, { key: 'w', name: 'workout' }] },
      descriptors: { h: { options: { title: 'Hjem' } }, w: { options: { title: 'Trening' } } },
      emitter: { emit },
      navigateToTab,
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    }) as unknown as BottomTabBarProps;

  test('Given another tab is pressed, then it opens, and the open one is only told about the press', async () => {
    const emit = jest.fn(() => ({ defaultPrevented: false }));
    const navigateToTab = jest.fn();
    await render(<TabMenu {...menu(emit, navigateToTab)} />);
    expect(screen.getByRole('tab', { name: 'Hjem', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Hjem'));
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'tabPress', target: 'h' }));
    expect(navigateToTab).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Trening'));
    expect(navigateToTab).toHaveBeenCalledWith('w');
  });

  test('Given a screen that stops the press, then the tab stays', async () => {
    const navigateToTab = jest.fn();
    await render(<TabMenu {...menu(jest.fn(() => ({ defaultPrevented: true })), navigateToTab)} />);
    await fireEvent.press(screen.getByText('Trening'));
    expect(navigateToTab).not.toHaveBeenCalled();
  });
});
