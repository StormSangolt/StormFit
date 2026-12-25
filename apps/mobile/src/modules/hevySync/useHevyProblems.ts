/** Hook: the user's workouts that are not in Hevy yet, for the history cards (#22). */
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import type { Result } from '@/lib/result';
import { useScreenFocus } from '@/lib/useScreenFocus';

import type { HevyProblem, HevyStatus } from './hevyStatus';

export type HevyProblems = ReadonlyMap<string, HevyProblem['state']>;
const NONE: HevyProblems = new Map();

/**
 * Asks when the screen shows and when the app comes back to it. Without an answer the last one is
 * kept: offline, nothing new is known. `userId` undefined (signed out, offline mode) asks nothing.
 */
export function useHevyProblems(userId: string | undefined, load: () => Promise<Result<HevyStatus>>): HevyProblems {
  const [answer, setAnswer] = useState<{ userId: string; problems: HevyProblems } | null>(null);
  useScreenFocus(
    useCallback(() => {
      if (!userId) return;
      let open = true;
      const ask = () =>
        void load().then((result) => {
          if (open && result.ok) setAnswer({ userId, problems: new Map(result.value.problems.map((p) => [p.workoutId, p.state])) });
        });
      ask();
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'active') ask();
      });
      return () => {
        open = false;
        app.remove();
      };
    }, [userId, load]),
  );
  // Never another account's answer.
  return answer && answer.userId === userId ? answer.problems : NONE;
}
