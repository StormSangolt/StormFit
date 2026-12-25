/** The user's own picture on Profile (#2). Tapping it lets them choose a new one or remove it. */
import Storage from 'expo-sqlite/kv-store';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { Result } from '@/lib/result';
import { useTheme } from '@/lib/theme';
import { choose, confirm, PRESSED } from '@/lib/ui';

import { AvatarCircle } from './ProfileAvatar';
import { SOCIAL_ERRORS } from './errors';

const SIZE = 48;
/** The last known path, so the picture (cached by expo-image) also shows without a network. */
const storageKey = (userId: string) => `profile.avatar.${userId}`;

/** Forgets the picture on this phone, when the account is deleted. */
export const forgetOwnAvatar = (userId: string): void => {
  Storage.removeItemSync(storageKey(userId));
};

interface OwnAvatarProps {
  userId: string;
  initials: string;
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<string | null>>;
  /** Gives the new path, or null when the user closed the picker. */
  pickAndSave: () => Promise<Result<string | null>>;
  remove: () => Promise<Result<null>>;
}

export function OwnAvatar({ userId, initials, load, pickAndSave, remove }: OwnAvatarProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [path, setPath] = useState<string | null>(() => Storage.getItemSync(storageKey(userId)));
  const [busy, setBusy] = useState(false);

  const show = (next: string | null) => {
    if (next) Storage.setItemSync(storageKey(userId), next);
    else forgetOwnAvatar(userId);
    setPath(next);
  };

  useEffect(() => {
    let current = true;
    void load().then((result) => {
      // Without an answer the last known picture stays.
      if (!current || !result.ok) return;
      if (result.value) Storage.setItemSync(storageKey(userId), result.value);
      else forgetOwnAvatar(userId);
      setPath(result.value);
    });
    return () => {
      current = false;
    };
  }, [load, userId]);

  const change = async () => {
    if (busy) return;
    const choice = path
      ? await choose({
          title: t('avatar.title'),
          message: t('avatar.message'),
          alternativeLabel: t('avatar.choose'),
          confirmLabel: t('avatar.remove'),
          cancelLabel: t('avatar.cancel'),
          destructive: true,
        })
      : 'alternative';
    if (choice === 'cancel') return;
    setBusy(true);
    const removing = choice === 'confirm';
    const result = await (removing ? remove() : pickAndSave());
    if (result.ok) {
      if (removing || result.value) show(result.value);
    } else {
      // The change may be stored although something failed after it: show what the server has.
      const stored = await load();
      if (stored.ok) show(stored.value);
    }
    setBusy(false);
    if (result.ok) return;
    const reason =
      result.code === SOCIAL_ERRORS.network.code ? 'offline' : result.code === SOCIAL_ERRORS.avatarUnreadable.code ? 'unreadable' : 'failed';
    await confirm({
      title: t('avatar.failedTitle'),
      message: `${t(`avatar.${reason}`)} (${result.code})`,
      confirmLabel: t('avatar.close'),
    });
  };

  return (
    <Pressable
      testID="profile-avatar"
      accessibilityRole="button"
      accessibilityLabel={t(path ? 'avatar.change' : 'avatar.add')}
      accessibilityState={{ busy }}
      onPress={() => void change()}
      hitSlop={6}
      style={({ pressed }) => pressed && PRESSED}
    >
      <AvatarCircle path={path} letters={initials} size={SIZE} />
      <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
        {busy ? (
          <ActivityIndicator size={10} color={colors.onPrimary} />
        ) : (
          <SymbolView name={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }} tintColor={colors.onPrimary} size={10} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
