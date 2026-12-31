/** «Ukas vær»: this week's trainings as wind, and how many are left to a storm. The map behind the tabs shows the same. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { STORM_WORKOUTS, windStep } from '@/lib/isobars';
import { radius, spacing, typography, useTheme } from '@/lib/theme';
import { PressableScale, Text, WindBarb } from '@/lib/ui';

interface Props {
  /** Finished workouts this week. */
  workouts: number;
  /** Opens the calendar. */
  onPress: () => void;
}

export function WeekWeather({ workouts, onPress }: Props) {
  const { t } = useTranslation('profile');
  const { colors } = useTheme();
  const step = windStep(workouts);
  const left = STORM_WORKOUTS - step;
  const name = t(`wind.${step}`, { ns: 'common' });
  const details = [t('weekWeather.count', { count: workouts }), left > 0 ? t('weekWeather.toStorm', { count: left }) : null]
    .filter((part) => part !== null)
    .join(' · ');
  return (
    <PressableScale
      testID="week-weather"
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${details}`}
      accessibilityHint={t('calendar.openLabel')}
      onPress={onPress}
      style={[styles.card, { backgroundColor: colors.surface }]}
    >
      <View style={[styles.sign, { backgroundColor: colors.primary }]}>
        <WindBarb step={step} color={colors.onPrimary} size={34} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
        <Text style={[styles.details, { color: colors.textMuted }]}>{details}</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, paddingRight: spacing.card, borderRadius: radius.lg },
  sign: { width: 54, height: 54, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  name: typography.title,
  details: { fontSize: 14, lineHeight: 19 },
});
