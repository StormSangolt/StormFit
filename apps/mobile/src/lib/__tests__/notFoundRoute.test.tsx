import { fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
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

let mockSession: object | null;
jest.mock('@/modules/auth', () => ({ useAuth: () => ({ session: mockSession }) }));

/** The same guards as the app's root layout. */
function Root() {
  return (
    <Stack>
      <Stack.Protected guard={mockSession !== null}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={mockSession === null}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
const routes = {
  _layout: Root,
  '(tabs)/index': () => <Text>Home</Text>,
  '(auth)/sign-in': () => <Text>Sign in</Text>,
  '+not-found': NotFoundRoute,
};

describe('unknown link (#374)', () => {
  beforeEach(() => {
    mockSession = {};
  });

  it.each([
    ['nb', 'Fant ikke siden', 'Gå til appen'],
    ['en', 'Page not found', 'Go to the app'],
  ])('Given the app is in %s, when a link it does not know opens it, then it says so and the button goes to the app', async (lng, title, button) => {
    await i18n.changeLanguage(lng);
    await renderRouter(routes, { initialUrl: '/no-such-page' });
    expect(screen.getByText(title)).toBeTruthy();

    await fireEvent.press(screen.getByText(button));
    expect(await screen.findByText('Home')).toBeTruthy();
    expect(screen.queryByText(title)).toBeNull();
  });

  it('Given I am signed out, when I press the button, then the sign-in page opens', async () => {
    mockSession = null;
    await i18n.changeLanguage('nb');
    await renderRouter(routes, { initialUrl: '/no-such-page' });

    await fireEvent.press(screen.getByText('Gå til appen'));
    expect(await screen.findByText('Sign in')).toBeTruthy();
  });
});
