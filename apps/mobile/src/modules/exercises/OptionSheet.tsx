/** Bottom sheet with a list to choose one from: the filters, and the rarer things an exercise can log (#225). */
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, ListRow, Sheet, useSheetInsets } from '@/lib/ui';

interface Props<K extends string> {
  title: string;
  options: readonly { key: K; label: string }[];
  /** May be a value outside the options; then none is marked. */
  selected: K;
  onPick: (key: K) => void;
  /** Text of the button that closes the sheet. */
  closeLabel: string;
  onClose: () => void;
}

export function OptionSheet<K extends string>({ title, options, selected, onPick, closeLabel, onClose }: Props<K>) {
  const { colors } = useTheme();
  const insets = useSheetInsets();

  return (
    <Sheet onClose={onClose} style={[styles.sheet, { paddingBottom: spacing.compact + insets.bottom }]}>
      {(close) => (
        <>
              <View style={styles.header}>
                <Text accessibilityRole="header" style={[typography.heading, styles.flex, { color: colors.text }]}>
                  {title}
                </Text>
                <Button label={closeLabel} variant="text" size="small" onPress={() => close()} />
              </View>
              <ScrollView style={styles.list}>
                {options.map(({ key, label }) => {
                  const isSelected = key === selected;
                  return (
                    <ListRow
                      key={key}
                      testID={`option-${key}`}
                      title={label}
                      role="radio"
                      selected={isSelected}
                      onPress={() => {
                        onPick(key);
                        close();
                      }}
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
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { maxHeight: '80%', borderTopWidth: 0, paddingHorizontal: 0 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.screen, paddingBottom: 4 },
  list: { flexGrow: 0, flexShrink: 1 },
});
