import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { db } from '@/db';
import { useDbQuery } from '@/db/useDbQuery';
import { safeBack } from '@/lib/navigation';
import { ExerciseDetailScreen, getExerciseListItem } from '@/modules/exercises';

export default function ExerciseDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [retryKey, setRetryKey] = useState(0);
  const exercise = useDbQuery(() => (id ? getExerciseListItem(db, id) : null), [id, retryKey], ['exercises']);

  return (
    <ExerciseDetailScreen
      exercise={exercise}
      onBack={() => safeBack()}
      onRetry={() => setRetryKey((n) => n + 1)}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
