import { repositoryDeps } from '@/lib/repositoryDeps';
import { SettingsScreen } from '@/modules/profile';
import { workoutRoutineSaver } from '@/wiring/saveWorkoutAsRoutine';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function SettingsRoute() {
  return <SettingsScreen deps={repositoryDeps} forgetWorkouts={workoutRoutineSaver.forget} />;
}
