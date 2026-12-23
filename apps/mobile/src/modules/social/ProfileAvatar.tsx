/** Round picture of a user: the first letter of the name until profile pictures exist (#2). */
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { profileName, type UserProfile } from './users';

export function ProfileAvatar({ profile, size }: { profile: UserProfile; size: number }) {
  const { colors } = useTheme();
  const letter = Array.from((profileName(profile) ?? '?').replace(/^@_*/, ''))[0] ?? '?';
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primarySoft }]}
    >
      <Text allowFontScaling={false} style={[styles.letter, { color: colors.onPrimarySoft, fontSize: size * 0.4 }]}>
        {letter.toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontWeight: '700' },
});
