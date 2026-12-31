/** What a Hevy measurements file will add (or did add), with what is left out. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

import type { MeasurementsPlan } from './importMeasurements';

export function MeasurementsPreview({ plan, done }: { plan: MeasurementsPlan; done: boolean }) {
  const { t } = useTranslation('hevyImport');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const notes = [
    ...(['badDates', 'emptyRows', 'invalidValues', 'mergedRows'] as const).map((kind) => ({ kind, count: plan.skipped[kind] })),
    { kind: 'futureDays' as const, count: plan.futureDays },
  ].filter((n) => n.count > 0);

  return (
    <>
      <Text style={styles.summary}>{t(done ? 'measurements.done' : 'measurements.added', { count: plan.added })}</Text>
      {plan.filled > 0 ? <Text style={styles.body}>{t('measurements.filled', { count: plan.filled })}</Text> : null}
      {plan.alreadyImported > 0 ? <Text style={styles.body}>{t('measurements.already', { count: plan.alreadyImported })}</Text> : null}
      {notes.length > 0 ? (
        <View style={styles.skipBox} testID="hevy-measurements-skipped">
          <Text style={styles.skipTitle}>{t('skip.title')}</Text>
          {notes.map(({ kind, count }) => (
            <Text key={kind} style={styles.skipLine}>
              • {t(`measurements.${kind}`, { count })}
            </Text>
          ))}
        </View>
      ) : null}
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    summary: { fontSize: 17, fontWeight: '700', color: colors.text },
    body: { color: colors.text, lineHeight: 21 },
    skipBox: {
      backgroundColor: colors.warningSoft,
      borderColor: colors.warningBorder,
      borderWidth: 1,
      borderRadius: radius.md,
      padding: 12,
      gap: 4,
    },
    skipTitle: { fontWeight: '700', color: colors.warningText },
    skipLine: { color: colors.warningText, lineHeight: 19 },
  });
