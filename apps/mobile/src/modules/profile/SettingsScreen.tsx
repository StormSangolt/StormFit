import { type ReactNode, useState } from 'react';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { storedLanguageChoice } from '@/i18n';
import { navPressProps, safeBack } from '@/lib/navigation';
import {
  ACCENT_NAMES,
  type AccentName,
  THEME_MODES,
  type ThemeMode,
  usePreferences,
} from '@/lib/preferences';
import { log } from '@/lib/log';
import { ACCENT_SWATCHES, radius, spacing, useTheme } from '@/lib/theme';
import { choose, confirm, DismissKeyboard, PRESSED, ScreenSafeArea, SegmentedControl, showToast } from '@/lib/ui';
import { WEIGHT_UNITS, type WeightUnit } from '@/lib/weight';
import { AUTH_ERRORS, signOut, useAuth } from '@/modules/auth';
import { workoutsToCsv } from '@/modules/hevyImport';
import { useSyncStatus } from '@/modules/sync';
import { getWorkoutViews, listFinishedWorkoutIds, type RepositoryDeps } from '@/modules/workout';

import { buildDataExport } from './dataExport';
import { type AccountPicture, deleteAccountAndLocalData, EXPORT_FILES } from './deleteAccount';
import { PROFILE_ERRORS } from './errors';
import { LanguagePicker } from './LanguagePicker';
import { saveToPickedFolder } from './saveExport';
import { UsernameSetting } from './UsernameSetting';

/**
 * Settings screen (`/settings`, opened from the Profile gear button):
 * Appearance (theme + accent), Training (kg/lbs, rest sound, language),
 * Data & Integrations (sync problems, Hevy import, privacy statement, CSV and JSON export), and Account
 * (username, private profile, sign out, delete the account).
 */
export function SettingsScreen({
  deps,
  forgetWorkouts,
  picture,
  privateProfile,
}: {
  deps: RepositoryDeps;
  /** Drops what the app remembers about these workouts outside the database, when the account is deleted. */
  forgetWorkouts?: (workoutIds: readonly string[]) => void;
  /** The profile picture (#2), removed with the account. */
  picture?: AccountPicture;
  /** The switch for a private profile (#8), from the social module. Not shown in offline mode. */
  privateProfile?: ReactNode;
}) {
  const { t } = useTranslation('profile');
  const { t: tAuth } = useTranslation('auth');
  const { session, offline } = useAuth();
  const userId = session?.user.id;
  const { preferences, setPreferences } = usePreferences();
  const { colors } = useTheme();
  const sync = useSyncStatus(deps.db, offline ? undefined : userId, deps.now);
  const notice = sync.notice;

  const themeOptions = THEME_MODES.map((mode: ThemeMode) => ({
    value: mode,
    label: t(`settings.theme.${mode}`),
  }));

  const unitOptions = WEIGHT_UNITS.map((unit: WeightUnit) => ({
    value: unit,
    label: t(`settings.unit.${unit}`),
  }));

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ kind: 'empty' | 'failed'; text: string } | null>(null);

  /**
   * Writes what `build` returns to a file and opens the share sheet; `null` means there is nothing to export.
   * Android's share sheet may have no way to keep the file on the phone, so there the user can also save it (#341).
   */
  const exportFile = async (
    operation: 'exportCsv' | 'exportJson',
    target: { name: string; mimeType: string; UTI: string },
    build: (userId: string) => string | null,
  ) => {
    if (!userId || exporting) return;
    setExportNotice(null);
    setExporting(true);
    try {
      const content = build(userId);
      if (content === null) {
        setExportNotice({ kind: 'empty', text: t(operation === 'exportCsv' ? 'settings.export.empty' : 'settings.export.emptyJson') });
        return;
      }
      if (Platform.OS === 'android') {
        const choice = await choose({
          title: target.name,
          message: t('settings.export.chooseMessage'),
          alternativeLabel: t('settings.export.save'),
          confirmLabel: t('settings.export.share'),
          cancelLabel: t('settings.export.cancel'),
        });
        if (choice === 'cancel') return;
        if (choice === 'alternative') {
          if (await saveToPickedFolder(target.name, target.mimeType, content)) showToast(t('settings.export.saved'));
          return;
        }
      }
      if (!(await Sharing.isAvailableAsync())) {
        setExportNotice({ kind: 'failed', text: t('settings.export.unavailable') });
        return;
      }
      const file = new File(Paths.cache, target.name);
      file.create({ overwrite: true });
      await file.write(content);
      await Sharing.shareAsync(file.uri, { mimeType: target.mimeType, UTI: target.UTI });
    } catch (error) {
      log.error(PROFILE_ERRORS.exportFailed.meaning, {
        code: PROFILE_ERRORS.exportFailed.code,
        flow: 'profile',
        operation,
        error,
      });
      setExportNotice({
        kind: 'failed',
        text: t('settings.export.failed', { code: PROFILE_ERRORS.exportFailed.code }),
      });
    } finally {
      setExporting(false);
    }
  };

  const exportCsv = () =>
    exportFile(
      'exportCsv',
      { name: EXPORT_FILES.csv, mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' },
      (id) => {
        const ids = listFinishedWorkoutIds(deps.db, id, null);
        return ids.length === 0 ? null : workoutsToCsv(getWorkoutViews(deps.db, ids), preferences.weightUnit);
      },
    );

  const exportJson = () =>
    exportFile('exportJson', { name: EXPORT_FILES.json, mimeType: 'application/json', UTI: 'public.json' }, (id) =>
      buildDataExport(deps.db, id, deps.now(), {
        email: offline ? null : (session?.user.email ?? null),
        createdAt: offline ? null : (session?.user.created_at ?? null),
        language: storedLanguageChoice(),
        settings: preferences,
      }),
    );

  const [deleting, setDeleting] = useState(false);

  /** Results are dialogs, not text on the page: nothing moves, and they show after sign-out too. */
  const askDeleteAccount = async () => {
    if (!userId || deleting) return;
    const sure = await confirm({
      title: t('settings.deleteAccount.title'),
      message: t('settings.deleteAccount.message'),
      confirmLabel: t('settings.deleteAccount.confirm'),
      cancelLabel: t('settings.deleteAccount.cancel'),
      destructive: true,
    });
    if (!sure) return;
    setDeleting(true);
    const outcome = await deleteAccountAndLocalData(deps.db, userId, forgetWorkouts, picture).finally(() => setDeleting(false));
    if (outcome.kind === 'deleted') return;
    const text =
      outcome.kind === 'localDataLeft' ? 'localDataLeft' : outcome.code === AUTH_ERRORS.deleteAccountOffline.code ? 'offline' : 'failed';
    await confirm({
      title: t(`settings.deleteAccount.${text}Title`),
      message: t(`settings.deleteAccount.${text}`, { code: outcome.code }),
      confirmLabel: t('settings.deleteAccount.close'),
    });
  };

  return (
    <DismissKeyboard>
      <ScreenSafeArea style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.back')}
            onPress={() => safeBack()}
            hitSlop={10}
            style={({ pressed }) => [
              styles.backButton,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && styles.pressed,
            ]}
          >
            <SymbolView
              name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
              tintColor={colors.text}
              size={18}
            />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]}>{t('settings.title')}</Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag">
          {/* Section 1: Appearance */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('settings.sections.appearance')}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{t('settings.theme.title')}</Text>
                <SegmentedControl
                  testID="settings-theme-control"
                  options={themeOptions}
                  value={preferences.themeMode}
                  onChange={(themeMode) => setPreferences({ themeMode })}
                />
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={styles.fieldGroup}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{t('settings.accent.title')}</Text>
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{t('settings.accent.subtitle')}</Text>
                <View style={styles.accentGrid}>
                  {ACCENT_NAMES.map((accent: AccentName) => {
                    const selected = preferences.accent === accent;
                    return (
                      <Pressable
                        key={accent}
                        testID={`settings-accent-${accent}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => setPreferences({ accent })}
                        style={({ pressed }) => [
                          styles.accentOption,
                          {
                            borderColor: selected ? colors.primary : colors.border,
                            backgroundColor: selected ? colors.primarySoft : colors.background,
                          },
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={[styles.swatch, { backgroundColor: ACCENT_SWATCHES[accent] }]} />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.accentLabel,
                            { color: selected ? colors.primary : colors.textMuted },
                            selected && styles.accentLabelSelected,
                          ]}
                        >
                          {t(`settings.accent.${accent}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>

          {/* Section 2: Training & Language */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('settings.sections.training')}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{t('settings.unit.title')}</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{t('settings.unit.subtitle')}</Text>
                </View>
                <View style={styles.unitControl}>
                  <SegmentedControl
                    testID="settings-unit-control"
                    options={unitOptions}
                    value={preferences.weightUnit}
                    onChange={(weightUnit) => setPreferences({ weightUnit })}
                  />
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={styles.rowBetween}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{t('settings.restSound.title')}</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{t('settings.restSound.subtitle')}</Text>
                </View>
                <Switch
                  testID="settings-rest-sound"
                  accessibilityLabel={t('settings.restSound.title')}
                  value={preferences.restSoundEnabled}
                  onValueChange={(restSoundEnabled) => setPreferences({ restSoundEnabled })}
                  trackColor={{ false: colors.neutral, true: colors.primary }}
                />
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              {/* Offline mode has no profile on a server to store the language on. */}
              <LanguagePicker userId={offline ? undefined : userId} />
            </View>
          </View>

          {/* Section 3: Data & Integrations */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('settings.sections.data')}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {offline ? (
                <>
                  <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{t('offlineMode')}</Text>
                  <View style={[styles.divider, { backgroundColor: colors.border }]} />
                </>
              ) : notice ? (
                <>
                  <View
                    style={[
                      styles.syncBar,
                      { backgroundColor: notice.kind === 'failed' ? colors.dangerSoft : colors.primarySoft },
                    ]}
                    testID="settings-sync-status"
                  >
                    <Text
                      style={[
                        styles.syncLabel,
                        { color: notice.kind === 'failed' ? colors.danger : colors.primary },
                      ]}
                    >
                      {t(`sync.${notice.kind}`, { count: notice.count })}
                    </Text>
                    <Pressable
                      style={({ pressed }) => [
                        styles.syncButton,
                        { backgroundColor: notice.kind === 'failed' ? colors.danger : colors.primary },
                        pressed && styles.pressed,
                      ]}
                      onPress={sync.retry}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.syncButtonText, { color: colors.onPrimary }]}>
                        {notice.kind === 'failed' ? t('sync.retry') : t('sync.syncNow')}
                      </Text>
                    </Pressable>
                  </View>
                  <View style={[styles.divider, { backgroundColor: colors.border }]} />
                </>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.actionRow,
                  { backgroundColor: pressed ? colors.surfaceMuted : colors.primarySoft },
                ]}
                {...navPressProps('/import-hevy')}
                accessibilityRole="button"
              >
                <Text style={[styles.linkText, { color: colors.primary }]}>{t('importHevy')}</Text>
                <Text style={[styles.chevron, { color: colors.primary }]}>›</Text>
              </Pressable>
              {/* The key lives on the server only, so offline mode has nowhere to put it. */}
              {offline ? null : (
                <Pressable
                  testID="settings-hevy-key"
                  style={({ pressed }) => [
                    styles.actionRow,
                    { backgroundColor: pressed ? colors.surfaceMuted : colors.primarySoft },
                  ]}
                  {...navPressProps('/hevy-key')}
                  accessibilityRole="button"
                >
                  <Text style={[styles.linkText, { color: colors.primary }]}>{t('hevyKey')}</Text>
                  <Text style={[styles.chevron, { color: colors.primary }]}>›</Text>
                </Pressable>
              )}
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <Pressable
                testID="settings-privacy"
                style={({ pressed }) => [
                  styles.actionRow,
                  { backgroundColor: pressed ? colors.surfaceMuted : colors.primarySoft },
                ]}
                {...navPressProps('/privacy')}
                accessibilityRole="button"
              >
                <Text style={[styles.linkText, { color: colors.primary }]}>{t('settings.privacy')}</Text>
                <Text style={[styles.chevron, { color: colors.primary }]}>›</Text>
              </Pressable>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <Pressable
                testID="settings-export-csv"
                style={({ pressed }) => [
                  styles.actionRow,
                  { backgroundColor: pressed ? colors.surfaceMuted : colors.primarySoft },
                  exporting && styles.disabled,
                ]}
                onPress={() => void exportCsv()}
                disabled={exporting}
                accessibilityRole="button"
              >
                <Text style={[styles.linkText, { color: colors.primary }]}>{t('settings.export.button')}</Text>
              </Pressable>
              <Pressable
                testID="settings-export-json"
                style={({ pressed }) => [
                  styles.actionRow,
                  { backgroundColor: pressed ? colors.surfaceMuted : colors.primarySoft },
                  exporting && styles.disabled,
                ]}
                onPress={() => void exportJson()}
                disabled={exporting}
                accessibilityRole="button"
              >
                <Text style={[styles.linkText, { color: colors.primary }]}>{t('settings.export.json')}</Text>
              </Pressable>
              {exportNotice ? (
                <Text
                  testID="settings-export-message"
                  accessibilityRole={exportNotice.kind === 'failed' ? 'alert' : undefined}
                  style={[
                    styles.rowSubtitle,
                    { color: exportNotice.kind === 'failed' ? colors.danger : colors.textMuted },
                  ]}
                >
                  {exportNotice.text}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Section 4: Account */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('settings.sections.account')}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {offline ? (
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{t('offlineMode')}</Text>
              ) : (
                <>
                  {session?.user.email ? (
                    <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                      {t('signedInAs', { email: session.user.email })}
                    </Text>
                  ) : null}
                  {userId ? <UsernameSetting userId={userId} /> : null}
                  {privateProfile}
                  <Pressable
                    style={({ pressed }) => [
                      styles.signOut,
                      { backgroundColor: colors.dangerSoft },
                      pressed && styles.pressed,
                      deleting && styles.disabled,
                    ]}
                    onPress={() => void signOut()}
                    disabled={deleting}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.signOutText, { color: colors.danger }]}>{tAuth('signOut')}</Text>
                  </Pressable>
                  <Pressable
                    testID="settings-delete-account"
                    style={({ pressed }) => [styles.deleteAccount, pressed && styles.pressed, deleting && styles.disabled]}
                    onPress={() => void askDeleteAccount()}
                    disabled={deleting}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: deleting, busy: deleting }}
                  >
                    <Text style={[styles.deleteAccountText, { color: colors.danger }]}>
                      {t(deleting ? 'settings.deleteAccount.busy' : 'settings.deleteAccount.button')}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>

          <Text style={[styles.version, { color: colors.textMuted }]}>
            {t('settings.version', { version: appVersion })}
          </Text>
        </ScrollView>
      </ScreenSafeArea>
    </DismissKeyboard>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.screen,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  content: { padding: spacing.screen, gap: 18, paddingBottom: 36 },
  section: { gap: 8 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 4,
  },
  card: {
    padding: spacing.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 14,
  },
  fieldGroup: { gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSubtitle: { fontSize: 12, lineHeight: 17 },
  unitControl: { width: 120 },
  divider: { height: 1 },
  accentGrid: { flexDirection: 'row', gap: 8, marginTop: 2 },
  accentOption: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 6,
  },
  swatch: { width: 22, height: 22, borderRadius: 11 },
  accentLabel: { fontSize: 12, fontWeight: '600' },
  accentLabelSelected: { fontWeight: '700' },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  syncLabel: { flex: 1, fontSize: 13, fontWeight: '700' },
  syncButton: { paddingVertical: 6, paddingHorizontal: 11, borderRadius: radius.sm },
  syncButtonText: { fontSize: 12, fontWeight: '700' },
  actionRow: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkText: { fontSize: 15, fontWeight: '700' },
  chevron: { fontSize: 20, fontWeight: '600', lineHeight: 20 },
  signOut: {
    minHeight: 46,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  signOutText: { fontSize: 15, fontWeight: '700' },
  deleteAccount: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteAccountText: { fontSize: 15, fontWeight: '500' },
  version: { fontSize: 12, textAlign: 'center', marginTop: 4 },
  pressed: PRESSED,
  disabled: { opacity: 0.5 },
});
