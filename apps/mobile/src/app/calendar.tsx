import { repositoryDeps } from '@/lib/repositoryDeps';
import { CalendarScreen } from '@/modules/profile';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function CalendarRoute() {
  return <CalendarScreen deps={repositoryDeps} />;
}
