/** Finish flow: shows unfinished sets or the summary sheet, then saves and confirms «Økt lagret». */
import type { TFunction } from 'i18next';
import { Alert } from 'react-native';

import type { Result } from '@/lib/result';
import { notify } from '@/lib/ErrorView';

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
    Alert.alert(
      t('finish.emptyTitle'),
      t('finish.emptyMessage'),
      [
        { text: t('set.cancel'), style: 'cancel' },
        { text: t('discard.confirm'), style: 'destructive', onPress: actions.onDiscard },
      ],
      { cancelable: true },
    );
    return;
  }
  if (counts.incompleteSets > 0) {
    actions.onIncomplete();
    return;
  }
  actions.onReady();
}
