/** Round picture of a user (#2): their profile picture, or the first letter of the name without one. */
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

import { avatarUri } from './avatar';
import { profileName, type UserProfile } from './users';

export function ProfileAvatar({ profile, size }: { profile: UserProfile; size: number }) {
  const letter = Array.from((profileName(profile) ?? '?').replace(/^@_*/, ''))[0] ?? '?';
  return <AvatarCircle path={profile.avatarPath ?? null} letters={letter.toUpperCase()} size={size} />;
}

/** The letters stay behind the picture, so they show while it loads and when it cannot be loaded. */
export function AvatarCircle({ path, letters, size }: { path: string | null; letters: string; size: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primarySoft }]}
    >
      <Text allowFontScaling={false} style={[styles.letter, { color: colors.onPrimarySoft, fontSize: size * (letters.length > 1 ? 0.35 : 0.4) }]}>
        {letters}
      </Text>
      {path ? <Image testID="avatar-image" source={avatarUri(path)} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" recyclingKey={path} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontWeight: '700' },
});
