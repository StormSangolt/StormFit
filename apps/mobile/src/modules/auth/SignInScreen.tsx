import { SymbolView } from 'expo-symbols';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, type TextInputProps, View } from 'react-native';

import { safePush } from '@/lib/navigation';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { Button, DismissKeyboard, ScreenSafeArea, ShakeView, Text, TextInput } from '@/lib/ui';
import { type AuthResult, resendSignUpCode, signIn, signUp, verifySignUpCode } from './actions';
import { AUTH_ERRORS } from './errors';
import {
  type AuthErrorKey,
  type SignInMode,
  CODE_LENGTH,
  EMAIL_ACCOUNTS_OPEN,
  MIN_PASSWORD_LENGTH,
  USERNAME_MAX_LENGTH,
  canResendCode,
  cleanCode,
  normalizeEmail,
  validateCode,
  validateEmail,
  validateReset,
  validateSignIn,
  validateSignUp,
} from './form';
import { signInWithGoogle } from './google';
import { createPasswordReset, requestPasswordReset } from './passwordReset';

/** Shared by every field: no capital letters, no autocorrect, no spell check. */
const PLAIN: TextInputProps = { autoCapitalize: 'none', autoCorrect: false, spellCheck: false };

export function SignInScreen({ emailAccountsOpen = EMAIL_ACCOUNTS_OPEN }: { emailAccountsOpen?: boolean }) {
  const { t } = useTranslation('auth');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [mode, setMode] = useState<SignInMode>('start');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  // The keyboard's submit key is not disabled like the buttons, and can come before `busy` has rendered.
  const running = useRef(false);
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [resetPassword] = useState(() => createPasswordReset());
  const [shakeKey, setShakeKey] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const usernameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  function switchMode(next: SignInMode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setConfirmPassword('');
    if (next === 'reset') setPassword('');
    setCode('');
  }

  async function run(action: () => Promise<AuthResult>, onCode?: () => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setInfo(null);
    let result: AuthResult;
    try {
      result = await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.error);
      setShakeKey((key) => key + 1);
    } else if (result.needsCode) onCode?.();
  }

  function submit() {
    if (mode === 'start') return void run(() => signInWithGoogle());
    const invalid =
      mode === 'signIn'
        ? validateSignIn(email, password)
        : mode === 'signUp'
          ? validateSignUp({ email, username, password, confirmPassword })
          : mode === 'forgot'
            ? validateEmail(email)
            : mode === 'reset'
              ? validateReset(code, password, confirmPassword)
              : validateCode(code);
    if (invalid) {
      setError(invalid);
      setShakeKey((key) => key + 1);
      return;
    }
    if (mode === 'signIn') void run(() => signIn(email, password));
    else if (mode === 'signUp') void run(() => signUp(email, password, username), () => switchMode('code'));
    else if (mode === 'forgot') void run(() => requestPasswordReset(email), () => switchMode('reset'));
    else if (mode === 'reset') void run(() => resetPassword(email, code, password));
    else void run(() => verifySignUpCode(email, code));
  }

  function resend() {
    if (mode === 'reset') {
      void run(
        () => requestPasswordReset(email),
        () => {
          setCode('');
          setInfo(t('resetCodeResent'));
        },
      );
      return;
    }
    void run(
      () => resendSignUpCode(email),
      () => {
        switchMode('code');
        setInfo(t('codeResent'));
      },
    );
  }

  const title = { start: t('title'), signIn: t('title'), signUp: t('signUp'), code: t('codeTitle'), forgot: t('forgotTitle'), reset: t('resetTitle') }[mode];
  const action = { start: t('continueWithGoogle'), signIn: t('signIn'), signUp: t('signUp'), code: t('confirm'), forgot: t('sendCode'), reset: t('savePassword') }[mode];
  const asksCode = mode === 'code' || mode === 'reset';
  const newPassword = mode === 'signUp' || mode === 'reset';

  return (
    <DismissKeyboard>
      <ScreenSafeArea style={styles.container} edges={['top', 'bottom']} wind={0.6} drifting>
        {mode === 'start' ? (
          <View style={styles.brand}>
            <Text style={styles.wordmark} numberOfLines={1} adjustsFontSizeToFit>
              StormFit
            </Text>
            <Text style={styles.tagline}>{t('tagline')}</Text>
          </View>
        ) : (
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
        )}
        <ShakeView shakeKey={shakeKey} style={styles.card}>
          {asksCode ? (
            <>
              <Text style={styles.hint}>{t(mode === 'reset' ? 'resetCodeSent' : 'codeSent', { email: normalizeEmail(email) })}</Text>
              <TextInput
                {...PLAIN}
                style={[styles.input, styles.codeInput]}
                placeholder={'0'.repeat(CODE_LENGTH)}
                placeholderTextColor={colors.placeholder}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                value={code}
                onChangeText={(v) => {
                  setCode(cleanCode(v));
                  setError(null);
                }}
                onSubmitEditing={mode === 'reset' ? () => passwordRef.current?.focus() : submit}
                accessibilityLabel={t('code')}
              />
            </>
          ) : null}
          {mode === 'forgot' ? <Text style={styles.hint}>{t('forgotHint')}</Text> : null}
          {asksCode || mode === 'start' ? null : (
            <TextInput
              {...PLAIN}
              style={styles.input}
              placeholder={t('email')}
              placeholderTextColor={colors.placeholder}
              autoComplete="email"
              textContentType="emailAddress"
              keyboardType="email-address"
              returnKeyType={mode === 'forgot' ? 'send' : 'next'}
              onSubmitEditing={mode === 'forgot' ? submit : () => (mode === 'signUp' ? usernameRef : passwordRef).current?.focus()}
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                setError(null);
              }}
              accessibilityLabel={t('email')}
            />
          )}
          {mode === 'signUp' ? (
            <>
              <TextInput
                {...PLAIN}
                ref={usernameRef}
                style={styles.input}
                placeholder={t('username')}
                placeholderTextColor={colors.placeholder}
                autoComplete="username-new"
                textContentType="nickname"
                maxLength={USERNAME_MAX_LENGTH}
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                value={username}
                onChangeText={(v) => {
                  setUsername(v);
                  setError(null);
                }}
                accessibilityLabel={t('username')}
              />
              <Text style={styles.hint}>{t('usernameHint')}</Text>
            </>
          ) : null}
          {mode === 'signIn' || newPassword ? (
            <View style={styles.passwordRow}>
              <TextInput
                {...PLAIN}
                ref={passwordRef}
                style={[styles.input, styles.passwordInput]}
                placeholder={newPassword ? t('newPassword', { min: MIN_PASSWORD_LENGTH }) : t('password')}
                placeholderTextColor={colors.placeholder}
                secureTextEntry={!showPassword}
                autoComplete={newPassword ? 'new-password' : 'current-password'}
                textContentType={newPassword ? 'newPassword' : 'password'}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setError(null);
                }}
                returnKeyType={newPassword ? 'next' : 'go'}
                onSubmitEditing={newPassword ? () => confirmRef.current?.focus() : submit}
                accessibilityLabel={t('password')}
              />
              <Pressable
                style={styles.eye}
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? t('hidePassword') : t('showPassword')}
              >
                <SymbolView
                  name={
                    showPassword
                      ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                      : { ios: 'eye', android: 'visibility', web: 'visibility' }
                  }
                  tintColor={colors.textMuted}
                  size={20}
                />
              </Pressable>
            </View>
          ) : null}
          {newPassword ? (
            <TextInput
              {...PLAIN}
              ref={confirmRef}
              style={styles.input}
              placeholder={t('confirmPassword')}
              placeholderTextColor={colors.placeholder}
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              textContentType="newPassword"
              value={confirmPassword}
              onChangeText={(v) => {
                setConfirmPassword(v);
                setError(null);
              }}
              returnKeyType="go"
              onSubmitEditing={submit}
              accessibilityLabel={t('confirmPassword')}
            />
          ) : null}
          {error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {t(`errors.${error}`, { min: MIN_PASSWORD_LENGTH, code: AUTH_ERRORS.unmappedAuthError.code })}
            </Text>
          ) : null}
          {info ? <Text style={styles.hint}>{info}</Text> : null}
          {canResendCode(mode, error) ? (
            <Pressable onPress={resend} disabled={busy}>
              <Text style={styles.link}>{t('sendNewCode')}</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            onPress={submit}
            disabled={busy}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={styles.buttonText}>{action}</Text>
            )}
          </Pressable>

          {mode === 'signIn' && emailAccountsOpen ? (
            <Pressable onPress={() => switchMode('forgot')} disabled={busy} accessibilityRole="button">
              <Text style={styles.link}>{t('forgotPassword')}</Text>
            </Pressable>
          ) : null}
          {asksCode ? (
            <View style={styles.links}>
              <Pressable onPress={resend} disabled={busy}>
                <Text style={styles.link}>{t('sendNewCode')}</Text>
              </Pressable>
              <Pressable onPress={() => switchMode('signIn')} disabled={busy}>
                <Text style={styles.link}>{t('back')}</Text>
              </Pressable>
            </View>
          ) : mode === 'start' ? (
            <Pressable onPress={() => switchMode('signIn')} disabled={busy} accessibilityRole="button">
              <Text style={styles.link}>{t('signInWithEmail')}</Text>
            </Pressable>
          ) : mode === 'signIn' && !emailAccountsOpen ? null : (
            <Pressable onPress={() => switchMode(mode === 'signIn' ? 'signUp' : 'signIn')} disabled={busy}>
              <Text style={styles.link}>
                {mode === 'signIn' ? t('switchToSignUp') : mode === 'forgot' ? t('back') : t('switchToSignIn')}
              </Text>
            </Pressable>
          )}
          {mode === 'signIn' ? (
            <Pressable onPress={() => switchMode('start')} disabled={busy} accessibilityRole="button">
              <Text style={styles.link}>{t('back')}</Text>
            </Pressable>
          ) : null}
        </ShakeView>
        <Button
          testID="sign-in-privacy"
          label={t('privacy')}
          variant="text"
          size="small"
          onPress={() => safePush('/privacy')}
          style={styles.privacy}
        />
      </ScreenSafeArea>
    </DismissKeyboard>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, padding: spacing.screen, gap: 16, justifyContent: 'center', backgroundColor: colors.background },
  brand: { gap: 4, marginBottom: 8 },
  wordmark: { fontSize: 54, fontWeight: '700', color: colors.text },
  tagline: { fontSize: 17, lineHeight: 23, color: colors.textMuted },
  title: { fontSize: 30, fontWeight: '700', color: colors.text },
  card: {
    padding: spacing.card,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    gap: 12,
  },
  input: {
    borderRadius: radius.md,
    backgroundColor: colors.background,
    color: colors.text,
    padding: 13,
    fontSize: 16,
  },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  eye: { position: 'absolute', right: 12, padding: 4 },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: 'center', fontVariant: ['tabular-nums'] },
  privacy: { alignSelf: 'center' },
  hint: { color: colors.textMuted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14 },
  button: {
    minHeight: 50,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryPressed },
  buttonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: colors.primary, fontWeight: '600', textAlign: 'center', marginTop: 4 },
});
