/** How hard a workout blew, as a wind barb with its name. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { windStepForSets } from '@/lib/isobars';
import { useTheme } from '@/lib/theme';
import { Text, WindBarb } from '@/lib/ui';

export function WorkoutWind({ workingSets }: { workingSets: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const step = windStepForSets(workingSets);
  return (
    <View style={styles.row}>
      <WindBarb step={step} color={colors.primary} size={26} />
      <Text style={[styles.name, { color: colors.text }]}>{t(`wind.${step}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 14, fontWeight: '700' },
});
