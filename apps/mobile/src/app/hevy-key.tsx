/** Route for the Hevy key screen (#18). */
import { safeBack } from '@/lib/navigation';
import { hasHevyKey, HevyKeyScreen, removeHevyKey, saveHevyKey, type HevyKeyApi } from '@/modules/hevySync';

const api: HevyKeyApi = {
  hasKey: () => hasHevyKey(),
  saveKey: (key) => saveHevyKey(key),
  removeKey: () => removeHevyKey(),
};

export default function HevyKeyRoute() {
  return <HevyKeyScreen api={api} onClose={() => safeBack()} />;
}

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
