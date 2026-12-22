import { useLocalSearchParams } from 'expo-router';

import { repositoryDeps } from '@/lib/repositoryDeps';
import { CalendarScreen } from '@/modules/profile';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function CalendarRoute() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  return <CalendarScreen deps={repositoryDeps} initialDate={date} />;
}
