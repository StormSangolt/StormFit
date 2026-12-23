/** Bottom sheet with a list to choose one from: the filters, and the rarer things an exercise can log (#225). */
import { SymbolView } from 'expo-symbols';

import { useTheme } from '@/lib/theme';
import { ListRow } from '@/lib/ui';

import { BottomSheet } from './BottomSheet';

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

  return (
    <BottomSheet title={title} closeLabel={closeLabel} onClose={onClose}>
      {options.map(({ key, label }) => {
        const isSelected = key === selected;
        return (
          <ListRow
            key={key}
            testID={`option-${key}`}
            title={label}
            role="radio"
            selected={isSelected}
            onPress={() => onPick(key)}
            trailing={
              isSelected ? (
                <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={colors.onPrimarySoft} size={20} />
              ) : null
            }
          />
        );
      })}
    </BottomSheet>
  );
}
