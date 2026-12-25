import { act, fireEvent, render, screen } from '@testing-library/react-native';

import i18n from '@/i18n';

import { type AuthResult, signIn } from '../actions';
import { signInWithGoogle } from '../google';
import { requestPasswordReset } from '../passwordReset';
import { SignInScreen } from '../SignInScreen';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: jest.fn(), removeItemSync: jest.fn() },
}));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('../actions', () => ({ signIn: jest.fn(), signUp: jest.fn(), resendSignUpCode: jest.fn(), verifySignUpCode: jest.fn() }));
const mockReset = jest.fn();
jest.mock('../passwordReset', () => ({ requestPasswordReset: jest.fn(), createPasswordReset: () => (...args: unknown[]) => mockReset(...args) }));
jest.mock('../google', () => ({ signInWithGoogle: jest.fn() }));

/** Opens the email form; most tests need the parts that are closed until email works (#4). */
async function renderEmailForm() {
  await render(<SignInScreen emailAccountsOpen />);
  await fireEvent.press(screen.getByText('Logg inn med e-post'));
}

describe('SignInScreen', () => {
  beforeEach(async () => {
    jest.mocked(signIn).mockReset();
    await i18n.changeLanguage('nb');
  });

  test('Given a sign-in is running, when I submit again from the keyboard, then no second request is sent until it answers', async () => {
    let answer: (result: AuthResult) => void = () => {};
    jest.mocked(signIn).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await renderEmailForm();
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
    await renderEmailForm();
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

  test('Given I forgot my password, when I type the code and a new password, then the new password is saved', async () => {
    jest.mocked(requestPasswordReset).mockResolvedValue({ ok: true, needsCode: true });
    mockReset.mockResolvedValue({ ok: true, needsCode: false });
    await renderEmailForm();
    await fireEvent.changeText(screen.getByLabelText('E-post'), 'a@example.com');
    await fireEvent.press(screen.getByText('Glemt passord?'));
    await fireEvent.press(screen.getByText('Send kode'));
    expect(requestPasswordReset).toHaveBeenCalledWith('a@example.com');

    await fireEvent.changeText(screen.getByLabelText('Kode'), '123 456');
    await fireEvent.changeText(screen.getByLabelText('Passord'), 'nytt-passord');
    await fireEvent.press(screen.getByText('Lagre passord'));
    expect(screen.getByText(i18n.t('auth:errors.passwordsDiffer'))).toBeTruthy();
    expect(mockReset).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Gjenta passord'), 'nytt-passord');
    await fireEvent.press(screen.getByText('Lagre passord'));
    expect(mockReset).toHaveBeenCalledWith('a@example.com', '123456', 'nytt-passord');
  });

  test('Given a signed-out user, when I press «Fortsett med Google» twice, then Google sign-in starts once', async () => {
    let answer: (result: AuthResult) => void = () => {};
    jest.mocked(signInWithGoogle).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render(<SignInScreen />);
    const google = screen.getByText('Fortsett med Google');
    await fireEvent.press(google);
    await fireEvent.press(google);
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);

    await act(async () => answer({ ok: false, error: 'network' }));
    expect(screen.getByText(i18n.t('auth:errors.network'))).toBeTruthy();
  });

  test('Given a signed-out user, when the sign-in screen opens, then Google is the main button and email is a smaller choice', async () => {
    await render(<SignInScreen />);
    expect(screen.getByRole('button', { name: 'Fortsett med Google' })).toBeTruthy();
    expect(screen.queryByLabelText('E-post')).toBeNull();

    await fireEvent.press(screen.getByText('Logg inn med e-post'));
    expect(screen.getByLabelText('E-post')).toBeTruthy();
    expect(screen.queryByText('Fortsett med Google')).toBeNull();

    await fireEvent.press(screen.getByText('Tilbake'));
    expect(screen.getByText('Fortsett med Google')).toBeTruthy();
  });

  test('Given email cannot be sent yet, when I sign in with email, then no new account or new password is offered', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('Logg inn med e-post'));
    expect(screen.queryByText(i18n.t('auth:switchToSignUp'))).toBeNull();
    expect(screen.queryByText('Glemt passord?')).toBeNull();
  });
});
