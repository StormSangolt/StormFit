/** Body weight screen (#35): log a weight for a day, see the trend graph and the entries newest first. */
import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useDbQuery } from '@/db/useDbQuery';
import type { RepositoryDeps } from '@/lib/deps';
import { notify } from '@/lib/ErrorView';
import { safeBack } from '@/lib/navigation';
import { usePreferences } from '@/lib/preferences';
import { attempt } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import {
  confirm,
  DismissKeyboard,
  MetricRow,
  PRESSED,
  ScreenSafeArea,
  ShakeView,
  Sheet,
  useSheetInsets,
  Text,
  TextInput,
} from '@/lib/ui';
import { displayWeightToKg, kgToDisplayWeight, type WeightUnit } from '@/lib/weight';
import { useAuth } from '@/modules/auth';
import { DayCalendar, TrendChart } from '@/modules/stats';
import { parseDecimal } from '@/modules/workout';

import { bodyWeightTrend, summarizeBodyWeight } from './bodyWeight';
import {
  BODY_WEIGHT_MAX_KG,
  BODY_WEIGHT_MIN_KG,
  type BodyWeightRecord,
  countOtherMeasurements,
  deleteBodyWeight,
  deleteOtherMeasurements,
  listBodyWeights,
  logBodyWeight,
} from './bodyWeightStorage';
import { PROFILE_ERRORS } from './errors';

const TABLES = ['body_measurements'] as const;
const NONE: BodyWeightRecord[] = [];

interface Props {
  deps: RepositoryDeps;
}

export function BodyWeightScreen({ deps }: Props) {
  const { t, i18n } = useTranslation('profile');
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unit = usePreferences().preferences.weightUnit;
  const userId = session?.user.id;

  const entries = useDbQuery(() => (userId ? listBodyWeights(deps.db, userId) : NONE), [userId], TABLES);
  const otherCount = useDbQuery(() => (userId ? countOtherMeasurements(deps.db, userId) : 0), [userId], TABLES);
  const [text, setText] = useState('');
  const [date, setDate] = useState(() => deps.now());
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const fullDate = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }), [i18n.language]);
  const shortDate = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }),
    [i18n.language],
  );
  const show = (kg: number) => t('bodyWeight.value', { value: number.format(kgToDisplayWeight(kg, unit)), unit });
  /** A change with its sign; rounded first, so a tiny change reads «0» and never «-0» or «+0». */
  const showChange = (kg: number) => {
    const value = Math.round(kgToDisplayWeight(kg, unit) * 10) / 10 || 0;
    return `${value > 0 ? '+' : ''}${t('bodyWeight.value', { value: number.format(value), unit })}`;
  };

  const summary = useMemo(
    () => summarizeBodyWeight(entries.map((e) => ({ date: e.date, weightKg: e.weightKg })), deps.now()),
    [entries, deps],
  );
  const trend = useMemo(
    () => bodyWeightTrend(entries.map((e) => ({ date: e.date, weightKg: e.weightKg })), deps.now()),
    [entries, deps],
  );
  const points = useMemo(
    () =>
      trend.points.map((p) => ({
        label: shortDate.format(p.date),
        x: p.date.getTime(),
        value: kgToDisplayWeight(p.weightKg, unit),
        trend: kgToDisplayWeight(p.trendKg, unit),
      })),
    [trend, shortDate, unit],
  );

  const errorText = (code: string, u: WeightUnit): string => {
    if (code === PROFILE_ERRORS.bodyWeightInvalid.code) {
      return t('bodyWeight.invalid', {
        min: number.format(Math.ceil(kgToDisplayWeight(BODY_WEIGHT_MIN_KG, u) * 10) / 10),
        max: number.format(Math.floor(kgToDisplayWeight(BODY_WEIGHT_MAX_KG, u))),
        unit: u,
      });
    }
    if (code === PROFILE_ERRORS.bodyWeightFutureDate.code) return t('bodyWeight.futureDate');
    return t('error.withCode', { ns: 'common', code });
  };

  const save = () => {
    if (!userId) return;
    const parsed = parseDecimal(text);
    const kg = parsed === null || parsed === undefined ? null : displayWeightToKg(parsed, unit);
    const result = attempt(() => logBodyWeight(deps, userId, { date, weightKg: kg }), PROFILE_ERRORS.bodyWeightSaveFailed, {
      flow: 'bodyWeight',
      operation: 'log',
    });
    if (result.ok) {
      // Out of the way of the graph and the new entry; it stays up after an error, to correct the number (#372).
      Keyboard.dismiss();
      setText('');
      setError(null);
      // Back to today: a date left on an old day would let the next weight replace that day's (#311).
      setDate(deps.now());
      notify(t('bodyWeight.saved', { date: fullDate.format(date) }));
      return;
    }
    setError(errorText(result.code, unit));
    setShakeKey((key) => key + 1);
  };

  const remove = (entry: BodyWeightRecord) => {
    if (!userId) return;
    void confirm({
      title: t('bodyWeight.deleteTitle'),
      message: t('bodyWeight.deleteMessage', { date: fullDate.format(entry.date) }),
      confirmLabel: t('bodyWeight.delete'),
      cancelLabel: t('bodyWeight.cancel'),
      destructive: true,
    }).then((confirmed) => {
      if (!confirmed) return;
      const result = attempt(() => deleteBodyWeight(deps, userId, entry.id), PROFILE_ERRORS.bodyWeightSaveFailed, {
        flow: 'bodyWeight',
        operation: 'delete',
      });
      if (!result.ok) notify(t('error.withCode', { ns: 'common', code: result.code }));
    });
  };

  const removeOther = async () => {
    if (!userId) return;
    const confirmed = await confirm({
      title: t('bodyWeight.other.deleteTitle'),
      message: t('bodyWeight.other.deleteMessage'),
      confirmLabel: t('bodyWeight.delete'),
      cancelLabel: t('bodyWeight.cancel'),
      destructive: true,
    });
    if (!confirmed) return;
    const result = attempt(() => deleteOtherMeasurements(deps, userId), PROFILE_ERRORS.bodyWeightSaveFailed, {
      flow: 'bodyWeight',
      operation: 'deleteOther',
    });
    notify(result.ok ? t('bodyWeight.other.deleted') : t('error.withCode', { ns: 'common', code: result.code }));
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.form}>
        <ShakeView shakeKey={shakeKey} style={styles.field}>
          <Text style={styles.label}>{t('bodyWeight.weightLabel', { unit })}</Text>
          <TextInput
            testID="body-weight-input"
            value={text}
            onChangeText={(next) => {
              setText(next);
              setError(null);
            }}
            keyboardType="decimal-pad"
            accessibilityLabel={t('bodyWeight.weightLabel', { unit })}
            placeholder={summary.latest !== null ? number.format(kgToDisplayWeight(summary.latest, unit)) : undefined}
            placeholderTextColor={colors.placeholder}
            style={styles.input}
            onSubmitEditing={save}
          />
        </ShakeView>
        <DateField
          label={t('bodyWeight.dateLabel')}
          value={date}
          maximumDate={deps.now()}
          shown={fullDate.format(date)}
          onChange={setDate}
          styles={styles}
          accent={colors.primary}
        />
        {error ? (
          <Text testID="body-weight-error" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Pressable
          testID="body-weight-save"
          accessibilityRole="button"
          onPress={save}
          style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
        >
          <Text style={styles.saveText}>{t('bodyWeight.save')}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('bodyWeight.chartTitle')}</Text>
        <MetricRow
          testID="body-weight-summary"
          items={[
            { label: t('bodyWeight.latest'), value: summary.latest !== null ? show(summary.latest) : t('bodyWeight.noValue'), accent: true },
            {
              label: t('bodyWeight.change'),
              value: summary.changeKg !== null ? showChange(summary.changeKg) : t('bodyWeight.noValue'),
            },
            { label: t('bodyWeight.entries'), value: String(entries.length) },
          ]}
        />
        <MetricRow
          testID="body-weight-trend"
          items={[
            {
              label: t('bodyWeight.average'),
              value: trend.latestTrendKg !== null ? show(trend.latestTrendKg) : t('bodyWeight.noValue'),
            },
            {
              label: t('bodyWeight.perWeek'),
              value: trend.weeklyChangeKg !== null ? showChange(trend.weeklyChangeKg) : t('bodyWeight.noValue'),
            },
          ]}
        />
        <View testID="body-weight-chart">
          <TrendChart
            points={points}
            formatValue={(v) => t('bodyWeight.value', { value: number.format(v), unit })}
            formatTick={(v) => number.format(v)}
            trendLabels={{
              measured: t('bodyWeight.measured'),
              trend: t('bodyWeight.average'),
              callout: (value) => t('bodyWeight.averageValue', { value }),
            }}
          />
        </View>
      </View>

      <Text style={styles.section}>{t('bodyWeight.entries')}</Text>
    </View>
  );

  return (
    <DismissKeyboard>
      <ScreenSafeArea style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.back')}
            onPress={() => safeBack()}
            hitSlop={10}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <SymbolView
              name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
              tintColor={colors.text}
              size={18}
            />
          </Pressable>
          <Text style={styles.title}>{t('bodyWeight.title')}</Text>
        </View>
        <FlatList
          testID="body-weight-list"
          data={entries}
          keyExtractor={(e) => e.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={header}
          ListEmptyComponent={<Text style={styles.empty}>{t('bodyWeight.empty')}</Text>}
          renderItem={({ item }) => (
            <View style={styles.row} testID={`body-weight-row-${item.id}`}>
              <Text style={styles.rowDate}>{fullDate.format(item.date)}</Text>
              <Text style={styles.rowValue}>{show(item.weightKg)}</Text>
              <Pressable
                testID={`body-weight-delete-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('bodyWeight.deleteLabel', { date: fullDate.format(item.date) })}
                onPress={() => remove(item)}
                hitSlop={8}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.danger} size={18} />
              </Pressable>
            </View>
          )}
          ListFooterComponent={
            otherCount > 0 ? (
              <View testID="body-weight-other" style={styles.other}>
                <Text style={styles.empty}>{t('bodyWeight.other.note', { count: otherCount })}</Text>
                <Pressable
                  testID="body-weight-other-delete"
                  accessibilityRole="button"
                  onPress={() => void removeOther()}
                  hitSlop={8}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Text style={styles.otherDelete}>{t('bodyWeight.other.delete')}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
          contentContainerStyle={styles.content}
        />
      </ScreenSafeArea>
    </DismissKeyboard>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** iPhone keeps Apple's date picker. Android's own follows the phone, not the app's theme and language (#323). */
function DateField({
  label,
  value,
  maximumDate,
  shown,
  onChange,
  styles,
  accent,
}: {
  label: string;
  value: Date;
  maximumDate: Date;
  shown: string;
  onChange: (date: Date) => void;
  styles: Styles;
  accent: string;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSheetInsets();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'android' ? (
        <>
          <Pressable
            testID="body-weight-date"
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${shown}`}
            style={({ pressed }) => [styles.input, pressed && styles.pressed]}
            onPress={() => {
              Keyboard.dismiss();
              setOpen(true);
            }}
          >
            <Text style={styles.inputText}>{shown}</Text>
          </Pressable>
          {open ? (
            <Sheet
              testID="body-weight-date-sheet"
              onClose={() => setOpen(false)}
              style={[styles.dateSheet, { paddingBottom: Math.max(26, insets.bottom + 12) }]}
            >
              {(close) => (
                <>
                  <Text style={styles.cardTitle}>{label}</Text>
                  <DayCalendar
                    value={value}
                    maximumDate={maximumDate}
                    onPick={(day) => {
                      onChange(day);
                      close();
                    }}
                  />
                </>
              )}
            </Sheet>
          ) : null}
        </>
      ) : (
        <DateTimePicker
          testID="body-weight-date"
          value={value}
          mode="date"
          display="compact"
          maximumDate={maximumDate}
          accentColor={accent}
          style={styles.iosDate}
          onValueChange={(_event, next) => onChange(next)}
        />
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: spacing.screen,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    dateSheet: { gap: 8 },
    // iOS draws the compact picker 8 points in from its own edge.
    iosDate: { alignSelf: 'flex-start', marginLeft: -8 },
    backButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    title: { fontSize: 20, fontWeight: '700', color: colors.text },
    content: { padding: spacing.screen, gap: 8, flexGrow: 1 },
    header: { gap: 14, marginBottom: 4 },
    form: {
      padding: spacing.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      gap: 10,
    },
    field: { gap: 4 },
    label: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.background,
    },
    inputText: { fontSize: 16, color: colors.text },
    error: { fontSize: 13, color: colors.danger },
    saveButton: {
      alignItems: 'center',
      paddingVertical: 12,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
    },
    saveText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      gap: 12,
    },
    cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 4 },
    empty: { fontSize: 14, color: colors.textMuted },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: spacing.card,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    other: { gap: 8, marginTop: 12 },
    otherDelete: { fontSize: 14, fontWeight: '700', color: colors.danger },
    rowDate: { flex: 1, fontSize: 15, color: colors.text },
    rowValue: { fontSize: 15, fontWeight: '700', color: colors.text },
    pressed: PRESSED,
  });
}
