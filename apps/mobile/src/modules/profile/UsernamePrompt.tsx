/** A card on Home that asks someone without a username to choose one, such as a new Google user (#358). */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { supabase } from '@/lib/supabase';
import { radius, spacing, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';
import { loadUsername } from '@/modules/auth';

import { UsernameForm } from './UsernameForm';

/** Shows nothing until the server says there is no name, so the app is never held back, also without network. */
export function UsernamePrompt({ userId }: { userId: string }) {
  const { t } = useTranslation('auth');
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let current = true;
    void loadUsername(supabase, userId).then((result) => {
      if (current && result.ok && result.value === null) setVisible(true);
    });
    return () => {
      current = false;
    };
  }, [userId]);

  if (!visible) return null;
  return (
    <View testID="username-prompt" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <UsernameForm userId={userId} onSaved={() => setVisible(false)} />
      <Button label={t('usernameLater')} variant="text" size="small" onPress={() => setVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 4, padding: spacing.card, borderRadius: radius.lg, borderWidth: 1 },
});
