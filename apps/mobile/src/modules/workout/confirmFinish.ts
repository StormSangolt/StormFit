/** Finish flow: shows unfinished sets or the summary sheet, then saves and confirms «Økt lagret». */
import type { TFunction } from 'i18next';

import type { Result } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { confirm } from '@/lib/ui';

interface FinishCounts {
  completedSets: number;
  incompleteSets: number;
}

/** Saves the workout and shows «Økt lagret», only if saving worked. */
export function finishWithReceipt(t: TFunction<'workout'>, onFinish: () => Result<unknown>): void {
  if (onFinish().ok) notify(t('finish.saved'));
}

/**
 * «Fullfør økt»:
 * - no ticked sets: asks to discard (nothing to save);
 * - some sets left: `onIncomplete` shows them (IncompleteSetsSheet);
 * - every set ticked: `onReady` opens the finish summary sheet (#24).
 */
export function confirmFinishWorkout(
  t: TFunction<'workout'>,
  counts: FinishCounts,
  actions: { onReady: () => void; onDiscard: () => void; onIncomplete: () => void },
): void {
  if (counts.completedSets === 0) {
    void confirm({
      title: t('finish.emptyTitle'),
      message: t('finish.emptyMessage'),
      confirmLabel: t('discard.confirm'),
      cancelLabel: t('set.cancel'),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) actions.onDiscard();
    });
    return;
  }
  if (counts.incompleteSets > 0) {
    actions.onIncomplete();
    return;
  }
  actions.onReady();
}
