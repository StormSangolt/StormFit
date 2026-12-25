import { act, fireEvent, render, screen } from '@testing-library/react-native';

import i18n from '@/i18n';

import { type AuthResult, signIn } from '../actions';
import { SignInScreen } from '../SignInScreen';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: jest.fn(), removeItemSync: jest.fn() },
}));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('../actions', () => ({ signIn: jest.fn(), signUp: jest.fn(), resendSignUpCode: jest.fn(), verifySignUpCode: jest.fn() }));

describe('SignInScreen', () => {
  beforeEach(async () => {
    jest.mocked(signIn).mockReset();
    await i18n.changeLanguage('nb');
  });

  test('Given a sign-in is running, when I submit again from the keyboard, then no second request is sent until it answers', async () => {
    let answer: (result: AuthResult) => void = () => {};
    jest.mocked(signIn).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('E-post'), 'a@example.com');
    await fireEvent.changeText(screen.getByLabelText('Passord'), 'secret-password');

    await fireEvent(screen.getByLabelText('Passord'), 'submitEditing');
    await fireEvent(screen.getByLabelText('Passord'), 'submitEditing');
    expect(signIn).toHaveBeenCalledTimes(1);

    await act(async () => answer({ ok: false, error: 'wrongCredentials' }));
    await fireEvent(screen.getByLabelText('Passord'), 'submitEditing');
    expect(signIn).toHaveBeenCalledTimes(2);
    await act(async () => answer({ ok: false, error: 'wrongCredentials' }));
  });

  test('Given the passwords differ, when I change the repeated password, then the error goes away', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText(i18n.t('auth:switchToSignUp')));
    await fireEvent.changeText(screen.getByLabelText('E-post'), 'a@example.com');
    await fireEvent.changeText(screen.getByLabelText(i18n.t('auth:username')), 'tester');
    await fireEvent.changeText(screen.getByLabelText('Passord'), 'secret-password');
    await fireEvent.changeText(screen.getByLabelText('Gjenta passord'), 'secret-passwor');
    await fireEvent(screen.getByLabelText('Gjenta passord'), 'submitEditing');
    expect(screen.getByText(i18n.t('auth:errors.passwordsDiffer'))).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Gjenta passord'), 'secret-password');
    expect(screen.queryByText(i18n.t('auth:errors.passwordsDiffer'))).toBeNull();
  });
});
