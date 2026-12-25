import { act } from '@testing-library/react-native';
import { type Href, router, Stack, Tabs } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';

import { useScreenFocus } from '../useScreenFocus';

// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));

const log: string[] = [];
const session: { signIn?: () => void } = {};

function Root() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    session.signIn = () => setSignedIn(true);
  }, []);
  return (
    <Stack>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="other" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function Home() {
  useScreenFocus(
    useCallback(() => {
      log.push('focus');
      return () => void log.push('blur');
    }, []),
  );
  return <Text>Home</Text>;
}

beforeEach(() => {
  log.length = 0;
});

test('Given the sign-in screens, When the user signs in and Home takes over, Then the effect runs once', async () => {
  await renderRouter({
    _layout: Root,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
      </Tabs>
    ),
    '(tabs)/index': Home,
    '(auth)/_layout': () => (
      <Stack>
        <Stack.Screen name="sign-in" />
      </Stack>
    ),
    '(auth)/sign-in': () => <Text>Sign in</Text>,
    other: () => <Text>Other</Text>,
  });
  expect(log).toEqual([]);
  await act(async () => session.signIn?.());
  expect(log).toEqual(['focus']);
});

test('Given Home, When another screen opens and closes again, Then the effect is cleaned up and runs again', async () => {
  await renderRouter({
    _layout: Root,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
      </Tabs>
    ),
    '(tabs)/index': Home,
    '(auth)/_layout': () => (
      <Stack>
        <Stack.Screen name="sign-in" />
      </Stack>
    ),
    '(auth)/sign-in': () => <Text>Sign in</Text>,
    other: () => <Text>Other</Text>,
  });
  await act(async () => session.signIn?.());
  await act(async () => router.push('/other' as Href));
  expect(log).toEqual(['focus', 'blur']);
  await act(async () => router.back());
  expect(log).toEqual(['focus', 'blur', 'focus']);
});
