/** The calm text for something in the social module that did not work: the reason and the code. */
import type { TFunction } from 'i18next';

import { SOCIAL_ERRORS } from './errors';

export function errorText(t: TFunction<'social'>, code: string): string {
  const reason =
    code === SOCIAL_ERRORS.network.code ? `${t('offline.title')}. ${t('offline.description')}` : t('follow.failed');
  return `${reason}\n${t('error.code', { ns: 'common', code })}`;
}
