/** What a social screen shows when the server gave no profiles: the reason, the code and «Prøv igjen». */
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/lib/ui';

import { SOCIAL_ERRORS } from './errors';

export function LoadFailed({ code, onRetry }: { code: string; onRetry: () => void }) {
  const { t } = useTranslation('social');
  const offline = code === SOCIAL_ERRORS.network.code;
  const codeText = t('error.code', { ns: 'common', code });
  return (
    <EmptyState
      testID="social-error"
      icon={
        offline
          ? { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' }
          : { ios: 'exclamationmark.triangle', android: 'error', web: 'error' }
      }
      title={offline ? t('offline.title') : t('error.title', { ns: 'common' })}
      description={offline ? `${t('offline.description')}\n${codeText}` : codeText}
      actionLabel={t('error.retry', { ns: 'common' })}
      onAction={onRetry}
      actionTestID="social-retry"
    />
  );
}
