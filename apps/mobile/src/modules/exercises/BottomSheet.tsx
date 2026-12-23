/** The frame of the exercise module's bottom sheets: title, close button, drag down or press outside to close (#225). */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, typography, useTheme } from '@/lib/theme';
import { Button, DragSheet } from '@/lib/ui';

interface Props {
  title: string;
  /** Text of the button that closes the sheet. */
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({ title, closeLabel, onClose, children }: Props) {
  const { colors } = useTheme();

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
          <DragSheet onDismiss={onClose} style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[typography.heading, styles.flex, { color: colors.text }]}>
                {title}
              </Text>
              <Button label={closeLabel} variant="text" size="small" onPress={onClose} />
            </View>
            <ScrollView style={styles.content}>{children}</ScrollView>
            <SafeAreaView edges={['bottom']} />
          </DragSheet>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: spacing.compact },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.screen, paddingBottom: 4 },
  content: { flexGrow: 0, flexShrink: 1 },
});
