import { repositoryDeps } from '@/lib/repositoryDeps';
import { BodyWeightScreen } from '@/modules/profile';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function BodyWeightRoute() {
  return <BodyWeightScreen deps={repositoryDeps} />;
}
