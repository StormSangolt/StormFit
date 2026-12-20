import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { LANGUAGE_CHOICES, type LanguageChoice, setLanguage, storedLanguageChoice } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { SegmentedControl } from '@/lib/ui';

async function chooseLanguage(choice: LanguageChoice, userId: string | undefined) {
  const language = await setLanguage(choice);
  // Best effort: also store it on the profile. Offline is fine; the local
  // choice is what the app uses. (Phase 2 moves this onto the outbox.)
  if (userId) {
    await supabase.schema('social').from('profiles').update({ locale: language }).eq('id', userId);
  }
}

export function LanguagePicker({ userId }: { userId?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [current, setCurrent] = useState<LanguageChoice>(storedLanguageChoice);
  const options = LANGUAGE_CHOICES.map((choice) => ({
    value: choice,
    label: t(`language.${choice}`),
  }));

  return (
    <View style={styles.container}>
      <Text style={[styles.heading, { color: colors.text }]}>{t('language.title')}</Text>
      <SegmentedControl
        testID="settings-language-control"
        options={options}
        value={current}
        onChange={(choice) => {
          setCurrent(choice);
          void chooseLanguage(choice, userId);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { fontSize: 15, fontWeight: '600' },
});
