/** Picker for the stats period: preset periods or a custom date range. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { AppModal, DragSheet, LIST_ENTERING, LIST_EXITING, useSheetInsets } from '@/lib/ui';

import { DayCalendar } from './DayCalendar';
import { SmoothHeight } from './SmoothHeight';
import { resolveDateRange, STATS_PERIODS, type StatsPeriod } from './periods';

export interface PeriodRange {
  from: Date;
  to: Date;
}

interface Props {
  /** Selected period, controlled by the parent. */
  value: StatsPeriod;
  /** Called when a period is chosen; custom choices also pass the resolved date range. */
  onChange: (period: StatsPeriod, range?: PeriodRange) => void;
  /** Optional custom range used to prefill the date fields. */
  customRange?: PeriodRange;
  /** Start times of finished workouts, read when a calendar opens; marks training days. */
  loadWorkoutDates?: () => Date[];
  /** Optional clock override for deterministic default custom dates. */
  today?: Date;
}

function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDay(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(date);
}

/** Parses a strict YYYY-MM-DD string as a local calendar date, rejecting impossible days. */
function parseIsoDate(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

/**
 * Shared compact period picker (#54–#56): a «3 mnd ▾» button that opens a sheet
 * with preset periods and a custom from/to range. Controlled via `value`/`onChange`.
 */
export function PeriodPicker({ value, onChange, customRange, loadWorkoutDates, today: todayProp }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const insets = useSheetInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const today = useMemo(() => todayProp ?? new Date(), [todayProp]);

  const initialCustom = useMemo(() => {
    const resolved = resolveDateRange('custom', today, {
      customFrom: customRange?.from,
      customTo: customRange?.to,
    });
    return { from: formatIsoDate(resolved.from), to: formatIsoDate(resolved.to) };
  }, [customRange, today]);

  const [open, setOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [appliedCustom, setAppliedCustom] = useState(initialCustom);
  const [fromText, setFromText] = useState(initialCustom.from);
  const [toText, setToText] = useState(initialCustom.to);

  /** The end being chosen in the calendar, which then takes the place of the periods in the sheet. */
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [workoutDates, setWorkoutDates] = useState<readonly Date[]>([]);

  const optionLabel = t(`periodPicker.options.${value}`);
  const customFrom = customRange?.from ?? parseIsoDate(appliedCustom.from);
  const customTo = customRange?.to ?? parseIsoDate(appliedCustom.to);
  // «Custom» says nothing about which days the numbers cover, so the button shows the dates.
  const customDates =
    value === 'custom' && customFrom && customTo
      ? `${formatDay(customFrom, i18n.language)} – ${formatDay(customTo, i18n.language)}`
      : null;
  const selected = showCustom ? 'custom' : value;

  const openSheet = () => {
    const seed = customRange
      ? { from: formatIsoDate(customRange.from), to: formatIsoDate(customRange.to) }
      : appliedCustom;
    setFromText(seed.from);
    setToText(seed.to);
    setShowCustom(value === 'custom');
    setPicking(null);
    setOpen(true);
  };

  const closeSheet = () => setOpen(false);

  const choose = (period: StatsPeriod) => {
    if (period === 'custom') {
      setShowCustom(true);
      return;
    }
    onChange(period);
    closeSheet();
  };

  const openCalendar = (end: 'from' | 'to') => {
    setWorkoutDates(loadWorkoutDates?.() ?? []);
    setPicking(end);
  };

  const pickDay = (day: Date) => {
    const iso = formatIsoDate(day);
    if (picking === 'from') {
      setFromText(iso);
      // ISO dates sort as text. A start after the end moves the end along, so the order is never wrong.
      if (iso > toText) setToText(iso);
    } else {
      setToText(iso);
    }
    setPicking(null);
  };

  const applyCustom = () => {
    const from = parseIsoDate(fromText);
    const to = parseIsoDate(toText);
    if (!from || !to) return;
    const resolved = resolveDateRange('custom', today, { customFrom: from, customTo: to });
    setAppliedCustom({ from: formatIsoDate(from), to: formatIsoDate(to) });
    onChange('custom', { from: resolved.from, to: resolved.to });
    setOpen(false);
  };

  return (
    <>
      <Pressable
        testID="period-picker-button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel={customDates ? `${optionLabel}: ${customDates}` : optionLabel}
      >
        <Text style={styles.buttonText}>{`${customDates ?? optionLabel} ▾`}</Text>
      </Pressable>
      {open ? (
        <AppModal transparent animationType="fade" visible onRequestClose={picking ? () => setPicking(null) : closeSheet}>
          <GestureHandlerRootView style={styles.root}>
          <View style={[styles.backdrop, { paddingTop: insets.top }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} />
            <DragSheet onDismiss={closeSheet} style={[styles.sheet, { paddingBottom: Math.max(26, insets.bottom + 12) }]} testID="period-picker-sheet">
              <SmoothHeight>
              {picking ? (
                <Animated.View key="calendar" entering={LIST_ENTERING} exiting={LIST_EXITING} style={styles.content}>
                  <View style={styles.calendarHeader}>
                    <Pressable testID="period-picker-back" accessibilityRole="button" hitSlop={12} onPress={() => setPicking(null)}>
                      <Text style={styles.back}>{`‹ ${t('dayCalendar.back')}`}</Text>
                    </Pressable>
                    <Text style={styles.calendarTitle}>{t(picking === 'from' ? 'dayCalendar.pickFrom' : 'dayCalendar.pickTo')}</Text>
                  </View>
                  <DayCalendar
                    value={parseIsoDate(picking === 'from' ? fromText : toText) ?? today}
                    minimumDate={picking === 'to' ? (parseIsoDate(fromText) ?? undefined) : undefined}
                    maximumDate={today}
                    workoutDates={workoutDates}
                    onPick={pickDay}
                  />
                </Animated.View>
              ) : (
                <Animated.View key="periods" entering={LIST_ENTERING} exiting={LIST_EXITING} style={styles.content}>
                  <Text style={styles.title}>{t('periodPicker.title')}</Text>
                  <View style={styles.grid}>
                    {STATS_PERIODS.map((period) => (
                      <Choice
                        key={period}
                        testID={`period-picker-option-${period}`}
                        label={t(`periodPicker.options.${period}`)}
                        selected={selected === period}
                        onPress={() => choose(period)}
                        styles={styles}
                      />
                    ))}
                  </View>
                  {showCustom ? (
                    <View style={styles.custom}>
                      <View style={styles.dateRow}>
                        <DateField testID="period-picker-from" label={t('periodPicker.from')} value={fromText} onPress={() => openCalendar('from')} styles={styles} />
                        <DateField testID="period-picker-to" label={t('periodPicker.to')} value={toText} onPress={() => openCalendar('to')} styles={styles} />
                      </View>
                      <Pressable
                        testID="period-picker-apply"
                        style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
                        onPress={applyCustom}
                        accessibilityRole="button"
                      >
                        <Text style={styles.primaryText}>{t('periodPicker.apply')}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </Animated.View>
              )}
              </SmoothHeight>
            </DragSheet>
          </View>
          </GestureHandlerRootView>
        </AppModal>
      ) : null}
    </>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** A date shown as a button that opens the calendar. */
function DateField({
  testID,
  label,
  value,
  onPress,
  styles,
}: {
  testID: string;
  label: string;
  value: string;
  onPress: () => void;
  styles: Styles;
}) {
  const { i18n } = useTranslation('stats');
  const date = parseIsoDate(value);
  const shown = date ? formatDay(date, i18n.language) : value;

  return (
    <View style={styles.dateField}>
      <Text style={styles.dateLabel}>{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        style={({ pressed }) => [styles.dateInput, pressed && styles.buttonPressed]}
        onPress={onPress}
      >
        <Text style={styles.dateText}>{shown}</Text>
      </Pressable>
    </View>
  );
}

function Choice({
  testID,
  label,
  selected,
  onPress,
  styles,
}: {
  testID: string;
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: Styles;
}) {
  return (
    <Pressable
      testID={testID}
      style={[styles.choice, selected && styles.choiceOn]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label} // without the hidden ✓
      accessibilityState={{ selected }}
    >
      {/* The ✓ always takes its space, so the buttons never move when one is picked. */}
      <Text style={[styles.choiceText, styles.check, !selected && styles.hidden]}>✓</Text>
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      alignSelf: 'flex-start',
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    buttonPressed: { backgroundColor: colors.surfaceMuted },
    buttonText: { fontSize: 14, fontWeight: '600', color: colors.text },
    root: { flex: 1 },
    content: { gap: 8 },
    backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 1,
      borderColor: colors.border,
      padding: spacing.screen,
      paddingTop: 0, // the drag handle gives the space
      paddingBottom: 26,
      gap: 8,
    },
    title: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 4 },
    calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
    calendarTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    back: { fontSize: 16, fontWeight: '600', color: colors.primary },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: {
      minWidth: 110,
      flexGrow: 1,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: radius.sm,
      backgroundColor: colors.background,
      borderWidth: 1.5,
      borderColor: colors.border,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
    },
    check: { color: colors.primary, marginRight: 4 },
    hidden: { opacity: 0 },
    choiceOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    choiceText: { fontSize: 15, fontWeight: '600', color: colors.text },
    choiceTextOn: { color: colors.primary },
    custom: { marginTop: 6, gap: 8 },
    dateRow: { flexDirection: 'row', gap: 8 },
    dateField: { flex: 1, gap: 4 },
    dateText: { fontSize: 15, color: colors.text },
    dateLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
    dateInput: {
      minHeight: 48,
      justifyContent: 'center',
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: radius.sm,
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    primary: {
      marginTop: 4,
      minHeight: 48,
      paddingVertical: 12,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryPressed: { backgroundColor: colors.primaryPressed },
    primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
  });
