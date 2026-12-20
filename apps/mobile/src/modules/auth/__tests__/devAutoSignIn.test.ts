import { devAutoSignInCredentials, type DevAutoSignInInput, isLocalHttpUrl } from '../devAutoSignIn';

const localDev: DevAutoSignInInput = {
  isDev: true,
  enabled: '1',
  supabaseUrl: 'http://192.168.1.64:54321',
  email: 'dev@stormfit.test',
  password: 'local-dev-password',
};

describe('1.2 dev auto sign-in', () => {
  it('Given a production build, when the app starts, then nobody is signed in automatically', () => {
    expect(devAutoSignInCredentials({ ...localDev, isDev: false })).toBeNull();
  });

  it('Given a Supabase URL that is not local, when the app starts, then nobody is signed in automatically', () => {
    for (const supabaseUrl of [
      'https://abcdefgh.supabase.co',
      'http://abcdefgh.supabase.co',
      'https://192.168.1.64:54321',
      'http://8.8.8.8:54321',
      'http://172.32.0.1:54321',
      'http://localhost.evil.com:54321',
      'not a url',
      undefined,
    ]) {
      expect(devAutoSignInCredentials({ ...localDev, supabaseUrl })).toBeNull();
    }
  });

  it('Given a dev build against local Supabase, when the flag is not exactly "1", then nobody is signed in automatically', () => {
    for (const enabled of [undefined, '', '0', 'true', 'yes']) {
      expect(devAutoSignInCredentials({ ...localDev, enabled })).toBeNull();
    }
  });

  it('Given missing credentials, when the app starts, then nobody is signed in automatically', () => {
    expect(devAutoSignInCredentials({ ...localDev, email: undefined })).toBeNull();
    expect(devAutoSignInCredentials({ ...localDev, password: '' })).toBeNull();
  });

  it('Given a dev build, the flag and local Supabase, when the app starts, then the seeded user is signed in', () => {
    expect(devAutoSignInCredentials(localDev)).toEqual({
      email: 'dev@stormfit.test',
      password: 'local-dev-password',
    });
  });
});

describe('isLocalHttpUrl', () => {
  it.each([
    'http://127.0.0.1:54321',
    'http://localhost:54321',
    'http://10.0.2.2:54321',
    'http://192.168.1.64:54321',
    'http://172.16.0.5:54321',
    'http://[::1]:54321',
  ])('accepts %s', (url) => {
    expect(isLocalHttpUrl(url)).toBe(true);
  });
});
