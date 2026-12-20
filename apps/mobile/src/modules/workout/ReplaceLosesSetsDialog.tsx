/** Dialog that warns that replacing an exercise deletes its logged sets. */
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '@/lib/ui';

interface Props {
  count: number;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before «Erstatt» deletes ticked sets (#28). Rendered by the exercise-picker route itself:
 * that route is a native modal, and on iOS a Modal from the root ConfirmDialogHost cannot be presented on top of it.
 */
export function ReplaceLosesSetsDialog({ count, onConfirm, onCancel }: Props) {
  const { t } = useTranslation('workout');
  return (
    <ConfirmDialog
      title={t('replace.confirmTitle')}
      message={t('replace.confirmMessage', { count })}
      confirmLabel={t('replace.confirm')}
      cancelLabel={t('set.cancel')}
      destructive
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
