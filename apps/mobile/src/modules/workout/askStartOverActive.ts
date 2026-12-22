/** Asks whether to resume the active workout or discard it and start a new one. */
import type { TFunction } from 'i18next';

import { choose } from '@/lib/ui';

interface Choice {
  /** The routine to start, or undefined for an empty workout. */
  routineName?: string;
  /** «Fortsett pågående økt»: open the active workout as it is. */
  onResume: () => void;
  /** «Start ny økt»: discard the active workout and start the new one. */
  onStartNew: () => void;
  t: TFunction<'workout'>;
  ask?: typeof choose;
}

/**
 * A workout is already active: «Avbryt» (stay), «Fortsett pågående økt» or
 * «Start ny økt». The message says plainly that «Start ny økt» discards the
 * active workout, so there is no second question.
 */
export function askStartOverActive({ routineName, onResume, onStartNew, t, ask = choose }: Choice): void {
  const message =
    routineName === undefined ? t('overActive.messageEmpty') : t('overActive.messageRoutine', { name: routineName });
  void ask({
    title: t('overActive.title'),
    message,
    confirmLabel: t('overActive.startNew'),
    alternativeLabel: t('overActive.resume'),
    cancelLabel: t('overActive.cancel'),
    destructive: true,
  }).then((choice) => {
    if (choice === 'confirm') onStartNew();
    else if (choice === 'alternative') onResume();
  });
}
