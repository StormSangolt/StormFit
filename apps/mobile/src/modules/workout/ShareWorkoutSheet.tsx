/** Sheet with the picture of a workout: pick color and light or dark, then share it. */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelRatio, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type Svg from 'react-native-svg';

import { ACCENT_NAMES, type AccentName, usePreferences } from '@/lib/preferences';
import { ACCENT_SWATCHES, radius, resolveTheme, spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, PRESSED, SegmentedControl, Sheet, Text, useSheetInsets } from '@/lib/ui';

import { ShareCard, SHARE_HEIGHT, SHARE_WIDTH } from './ShareCard';
import { shareCardContent } from './shareContent';
import { sharePicture } from './sharePicture';
import type { WorkoutView } from './storage';

interface Props {
  workout: WorkoutView;
  onClose: () => void;
}

export function ShareWorkoutSheet({ workout, onClose }: Props) {
  const { t, i18n } = useTranslation('workout');
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSheetInsets();
  const screen = useWindowDimensions();
  const { weightUnit } = usePreferences().preferences;
  const [accent, setAccent] = useState<AccentName>(theme.accent);
  const [look, setLook] = useState(theme.scheme);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picture = useRef<Svg>(null);

  const content = useMemo(
    () => shareCardContent(workout, t('finish.summaryTitle'), weightUnit, i18n.language),
    [workout, t, weightUnit, i18n.language],
  );
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }).format(workout.startedAt);
  const card = { content, date, colors: resolveTheme(look, look, accent).colors };
  // The whole picture and the choices below it fit without scrolling, also on a small phone.
  const width = Math.min(screen.width - 2 * spacing.screen, (screen.height * 0.46 * SHARE_WIDTH) / SHARE_HEIGHT);

  const share = async () => {
    if (busy || !picture.current) return;
    setBusy(true);
    setProblem(null);
    const result = await sharePicture(picture.current, SHARE_WIDTH, SHARE_HEIGHT, t('share.title'));
    setBusy(false);
    if (!result.ok) setProblem(t('share.failed', { code: result.code }));
    else if (!result.value) setProblem(t('share.unavailable'));
  };

  return (
    <Sheet onClose={onClose} closeLabel={t('set.cancel')} testID="share-workout">
      {() => (
        <View style={[styles.content, { paddingBottom: Math.max(spacing.screen, insets.bottom + 12) }]}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('share.title')}
          </Text>
          <View
            style={styles.picture}
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('share.preview', {
              summary: [content.title.join(' '), t(`wind.${content.step}`, { ns: 'common' }), content.duration, content.volume].join(', '),
            })}
          >
            <ShareCard {...card} width={width} />
          </View>
          {/* The one that is saved. iOS draws the picture at the size the view has, so this one has the size of the file. */}
          <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ShareCard {...card} ref={picture} width={SHARE_WIDTH / PixelRatio.get()} />
          </View>
          <View style={styles.accents} accessibilityRole="radiogroup" accessibilityLabel={t('share.accent')}>
            {ACCENT_NAMES.map((name) => (
              <Pressable
                key={name}
                testID={`share-accent-${name}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: accent === name }}
                accessibilityLabel={t(`settings.accent.${name}`, { ns: 'profile' })}
                onPress={() => setAccent(name)}
                style={({ pressed }) => [styles.accent, accent === name && { backgroundColor: colors.text }, pressed && styles.pressed]}
              >
                <View style={[styles.swatch, { backgroundColor: ACCENT_SWATCHES[name] }]} />
              </Pressable>
            ))}
            <View style={styles.look} accessibilityLabel={t('share.look')}>
              <SegmentedControl
                testID="share-look"
                options={[
                  { value: 'light', label: t('share.light') },
                  { value: 'dark', label: t('share.dark') },
                ]}
                value={look}
                onChange={setLook}
              />
            </View>
          </View>
          {problem ? (
            <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">
              {problem}
            </Text>
          ) : null}
          <Button testID="share-submit" label={t('share.button')} onPress={() => void share()} disabled={busy} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  title: typography.display,
  picture: { alignSelf: 'center', borderRadius: radius.md, overflow: 'hidden' },
  hidden: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  accents: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  accent: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 34, height: 34, borderRadius: radius.pill },
  look: { flex: 1, marginLeft: 10 },
  pressed: PRESSED,
});
