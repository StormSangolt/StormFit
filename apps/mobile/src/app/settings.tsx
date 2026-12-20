import { repositoryDeps } from '@/lib/repositoryDeps';
import { SettingsScreen } from '@/modules/profile';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function SettingsRoute() {
  return <SettingsScreen deps={repositoryDeps} />;
}
