/** Who can see a workout (#12): the user's followers or only the user. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Visibility } from '@/db/schema';
import { useTheme } from '@/lib/theme';
import { SegmentedControl } from '@/lib/ui';

interface Props {
  value: Visibility;
  onChange: (value: Visibility) => void;
}

export function VisibilityPicker({ value, onChange }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{t('visibility.label')}</Text>
      <SegmentedControl
        testID="workout-visibility"
        options={[
          { value: 'followers', label: t('visibility.followers') },
          { value: 'private', label: t('visibility.private') },
        ]}
        // `public` reaches followers only, just like `followers`, so it is not a choice of its own.
        value={value === 'private' ? 'private' : 'followers'}
        onChange={onChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 5 },
  label: { fontSize: 13, fontWeight: '600' },
});
