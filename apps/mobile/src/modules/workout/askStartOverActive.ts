/** Asks whether to resume the active workout or discard it and start a new one. */
import type { TFunction } from 'i18next';
import { Alert, type AlertButton, type AlertOptions } from 'react-native';

interface Choice {
  /** The routine to start, or undefined for an empty workout. */
  routineName?: string;
  /** «Fortsett pågående økt»: open the active workout as it is. */
  onResume: () => void;
  /** «Start ny økt»: discard the active workout and start the new one. */
  onStartNew: () => void;
  t: TFunction<'workout'>;
  alert?: (title: string, message: string | undefined, buttons: AlertButton[], options?: AlertOptions) => void;
}

/**
 * A workout is already active: «Avbryt» (stay), «Fortsett pågående økt» or
 * «Start ny økt». The message says plainly that «Start ny økt» discards the
 * active workout, so there is no second question.
 */
export function askStartOverActive({ routineName, onResume, onStartNew, t, alert = Alert.alert }: Choice): void {
  const message =
    routineName === undefined ? t('overActive.messageEmpty') : t('overActive.messageRoutine', { name: routineName });
  alert(
    t('overActive.title'),
    message,
    [
      { text: t('overActive.cancel'), style: 'cancel' },
      { text: t('overActive.resume'), onPress: onResume },
      { text: t('overActive.startNew'), style: 'destructive', onPress: onStartNew },
    ],
    { cancelable: true },
  );
}
