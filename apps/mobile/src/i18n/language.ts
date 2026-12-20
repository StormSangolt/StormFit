export const SUPPORTED_LANGUAGES = ['nb', 'en'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
/** What the user picks in Settings: a fixed language, or follow the phone (the default). */
export type LanguageChoice = Language | 'system';
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ['system', ...SUPPORTED_LANGUAGES];

export const FALLBACK_LANGUAGE: Language = 'en';

/** Norwegian variants all map to Bokmål for now. */
const ALIASES: Record<string, Language> = {
  nb: 'nb',
  no: 'nb',
  nn: 'nb',
  en: 'en',
};

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Picks the app language: an explicit user choice wins, then the first
 * supported device language, then English.
 */
export function resolveLanguage(
  stored: string | null | undefined,
  deviceLanguageCodes: readonly (string | null | undefined)[],
): Language {
  if (isLanguage(stored)) return stored;
  for (const code of deviceLanguageCodes) {
    const match = code ? ALIASES[code.toLowerCase()] : undefined;
    if (match) return match;
  }
  return FALLBACK_LANGUAGE;
}

/** The saved choice; anything missing or unknown means «follow the phone». */
export function parseLanguageChoice(stored: string | null | undefined): LanguageChoice {
  return isLanguage(stored) ? stored : 'system';
}
