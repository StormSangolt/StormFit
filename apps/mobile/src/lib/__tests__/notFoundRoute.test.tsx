import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import NotFoundRoute from '@/app/+not-found';
import i18n from '@/i18n';

// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: jest.fn(), removeItemSync: jest.fn() },
}));

describe('unknown link (#374)', () => {
  it.each([
    ['nb', 'Fant ikke siden', 'Gå til appen'],
    ['en', 'Page not found', 'Go to the app'],
  ])('Given the app is in %s, when a link it does not know opens it, then it says so and the button goes to the app', async (lng, title, button) => {
    await i18n.changeLanguage(lng);
    await renderRouter({ index: () => <Text>Home</Text>, '+not-found': NotFoundRoute }, { initialUrl: '/no-such-page' });
    expect(screen.getByText(title)).toBeTruthy();

    await fireEvent.press(screen.getByText(button));
    expect(await screen.findByText('Home')).toBeTruthy();
    expect(screen.queryByText(title)).toBeNull();
  });
});
