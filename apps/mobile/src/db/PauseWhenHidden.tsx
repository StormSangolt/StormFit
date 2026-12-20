import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';

import { DbQueryPausedContext } from './useDbQuery';

/** Wrap a tab's content: its database reads wait while another screen shows, and catch up once it shows again. */
export function PauseWhenHidden({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  return <DbQueryPausedContext.Provider value={!focused}>{children}</DbQueryPausedContext.Provider>;
}
