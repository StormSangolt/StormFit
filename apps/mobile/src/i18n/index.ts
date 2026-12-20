import { getLocales } from 'expo-localization';
import Storage from 'expo-sqlite/kv-store';
import { createInstance } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import { type Language, type LanguageChoice, parseLanguageChoice, resolveLanguage } from './language';
import { defaultNS, resources } from './resources';

export { LANGUAGE_CHOICES, SUPPORTED_LANGUAGES, type Language, type LanguageChoice } from './language';
export { useTranslation };

const STORAGE_KEY = 'settings.language';

const i18n = createInstance();

function deviceLanguageCodes(): (string | null)[] {
  return getLocales().map((l) => l.languageCode);
}

function initialLanguage(): Language {
  return resolveLanguage(Storage.getItemSync(STORAGE_KEY), deviceLanguageCodes());
}

/** The saved language choice, or `system` when the app follows the phone. */
export function storedLanguageChoice(): LanguageChoice {
  return parseLanguageChoice(Storage.getItemSync(STORAGE_KEY));
}

void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.en),
  lng: initialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

/**
 * Changes the language now and remembers the choice on this device. `system` forgets the
 * saved choice and follows the phone's language (English if it is not supported). Returns
 * the language now in use.
 */
export async function setLanguage(choice: LanguageChoice): Promise<Language> {
  if (choice === 'system') Storage.removeItemSync(STORAGE_KEY);
  else Storage.setItemSync(STORAGE_KEY, choice);
  const language = resolveLanguage(choice === 'system' ? null : choice, deviceLanguageCodes());
  await i18n.changeLanguage(language);
  return language;
}

export function currentLanguage(): Language {
  return resolveLanguage(i18n.language, []);
}

/** Locale-aware number formatting, e.g. `formatNumber(1234.5)` → "1 234,5" in nb. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(currentLanguage(), options).format(value);
}

export function formatDate(value: Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(currentLanguage(), options).format(value);
}

export default i18n;
