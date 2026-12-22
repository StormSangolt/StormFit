/** Bottom sheet with a list to choose one or several from: muscles, equipment or what an exercise logs (#225). */
import { SymbolView } from 'expo-symbols';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, typography, useTheme } from '@/lib/theme';
import { Button, DragSheet, ListRow } from '@/lib/ui';

interface Props<K extends string> {
  title: string;
  options: readonly { key: K; label: string }[];
  selected: readonly K[];
  /** One of the options (`radio`) or several of them (`checkbox`). */
  multiple?: boolean;
  onPick: (key: K) => void;
  /** Text of the button that closes the sheet. */
  closeLabel: string;
  onClose: () => void;
}

export function OptionSheet<K extends string>({ title, options, selected, multiple = false, onPick, closeLabel, onClose }: Props<K>) {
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
            <ScrollView style={styles.list}>
              {options.map(({ key, label }) => {
                const isSelected = selected.includes(key);
                return (
                  <ListRow
                    key={key}
                    testID={`option-${key}`}
                    title={label}
                    role={multiple ? 'checkbox' : 'radio'}
                    selected={isSelected}
                    onPress={() => onPick(key)}
                    trailing={
                      isSelected ? (
                        <SymbolView
                          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                          tintColor={colors.onPrimarySoft}
                          size={20}
                        />
                      ) : null
                    }
                  />
                );
              })}
            </ScrollView>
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
  sheet: { maxHeight: '80%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: spacing.compact },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.screen, paddingBottom: 4 },
  list: { flexGrow: 0, flexShrink: 1 },
});
