/** Lets a route with unsaved edits ask before iOS swipe-back or pull-down removes it (#301). */
import { usePreventRemove } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { safeBack } from './navigation';

/** Asks before throwing edits away, then runs `proceed` (the default is the screen's own `onClose`). */
export type GuardedCancel = (proceed?: () => void) => void;

/**
 * The screen reports unsaved edits with `onUnsavedChange` and puts its own «Avbryt» flow in `cancelRef`.
 * While there are unsaved edits, leaving the route runs that flow; confirmed, the blocked gesture is carried out.
 * `close` leaves without asking, for after a save or a confirmed discard.
 */
export function useLeaveGuard() {
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const cancelRef = useRef<GuardedCancel | null>(null);
  const disablePrevention = usePreventRemove(hasUnsaved, ({ repeat }) => {
    cancelRef.current?.(() => {
      setHasUnsaved(false);
      repeat();
    });
  });
  const close = useCallback(() => {
    setHasUnsaved(false);
    disablePrevention();
    safeBack();
  }, [disablePrevention]);
  return { close, onUnsavedChange: setHasUnsaved, cancelRef };
}
