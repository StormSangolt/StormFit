const mockStore = new Map<string, string>();
let mockDeviceCodes: (string | null)[] = ['nb'];

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockStore.get(key) ?? null,
    setItemSync: (key: string, value: string) => void mockStore.set(key, value),
    removeItemSync: (key: string) => mockStore.delete(key),
  },
}));
jest.mock('expo-localization', () => ({
  getLocales: () => mockDeviceCodes.map((languageCode) => ({ languageCode })),
}));

type I18nModule = typeof import('../index');

/** Loads a fresh copy of the i18n module, like a cold app start. */
function startApp(): I18nModule {
  let mod!: I18nModule;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module copy per call
    mod = require('../index') as I18nModule;
  });
  return mod;
}

beforeEach(() => {
  mockStore.clear();
  mockDeviceCodes = ['nb'];
});

describe('language choice (#290)', () => {
  test('Given the app in Norwegian, when I pick English, then the texts switch at once without restart', async () => {
    const app = startApp();
    expect(app.default.t('language.title')).toBe('Språk');

    await app.setLanguage('en');

    expect(app.default.t('language.title')).toBe('Language');
    expect(app.currentLanguage()).toBe('en');
  });

  test('Given I picked English on a Norwegian phone, when I close and open the app, then English is still used', async () => {
    await startApp().setLanguage('en');

    const reopened = startApp();

    expect(reopened.currentLanguage()).toBe('en');
    expect(reopened.storedLanguageChoice()).toBe('en');
  });

  test('Given I picked English, when I choose «Følg telefonen», then the app follows a Norwegian phone again', async () => {
    const app = startApp();
    await app.setLanguage('en');

    const used = await app.setLanguage('system');

    expect(used).toBe('nb');
    expect(app.currentLanguage()).toBe('nb');
    expect(startApp().storedLanguageChoice()).toBe('system');
  });

  test('Given the default choice and a phone language the app does not support, then English is used', () => {
    mockDeviceCodes = ['de'];

    const app = startApp();

    expect(app.storedLanguageChoice()).toBe('system');
    expect(app.currentLanguage()).toBe('en');
  });
});
