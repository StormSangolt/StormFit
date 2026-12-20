/** Asks before discarding the active workout. */
import type { TFunction } from 'i18next';

import { confirm } from '@/lib/ui';

/** Asks «Forkaste økten?» with «Avbryt» / «Forkast»; only «Forkast» calls `onDiscard`. */
export function confirmDiscardWorkout(t: TFunction<'workout'>, onDiscard: () => void): void {
  void confirm({
    title: t('discard.title'),
    message: t('discard.message'),
    confirmLabel: t('discard.confirm'),
    cancelLabel: t('set.cancel'),
    destructive: true,
  }).then((confirmed) => {
    if (confirmed) onDiscard();
  });
}
