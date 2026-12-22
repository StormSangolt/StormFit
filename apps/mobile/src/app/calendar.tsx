import { useLocalSearchParams } from 'expo-router';

import { repositoryDeps } from '@/lib/repositoryDeps';
import { CalendarScreen } from '@/modules/profile';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function CalendarRoute() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  // The week card prefetches this route without a date, and push reuses that mounted screen: the key makes it start over.
  return <CalendarScreen key={date ?? ''} deps={repositoryDeps} initialDate={date} />;
}
