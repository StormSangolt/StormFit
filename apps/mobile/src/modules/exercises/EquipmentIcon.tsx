import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/lib/theme';

import { customEquipmentTypes, type Equipment, equipmentTypes } from './search';

export interface EquipmentIconProps {
  /** Hevy equipment key (null/undefined maps to bodyweight `none`). */
  equipment: string | null | undefined;
  size?: number;
  /** Defaults to the theme's muted text color. */
  color?: string;
}

const KNOWN_EQUIPMENT: ReadonlySet<string> = new Set<string>([...equipmentTypes, ...customEquipmentTypes]);

/** Normalizes nullable/unknown equipment values to one of the known Equipment keys. */
export function normalizeEquipment(equipment: string | null | undefined): Equipment {
  if (!equipment) return 'none';
  if (KNOWN_EQUIPMENT.has(equipment)) return equipment as Equipment;
  return 'other';
}

/**
 * Clean 24x24 stroke-based SVG icon for each equipment category.
 * Original vector artwork created for StormFit (100% offline).
 */
export function EquipmentIcon({ equipment, size = 16, color }: EquipmentIconProps) {
  const theme = useTheme();
  const iconColor = color ?? theme.colors.textMuted;
  const kind = normalizeEquipment(equipment);
  const stroke = {
    stroke: iconColor,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`equipment-icon-${kind}`}>
      {kind === 'barbell' ? (
        <>
          <Line x1="2" y1="12" x2="22" y2="12" {...stroke} />
          <Rect x="4.5" y="7" width="2.5" height="10" rx="0.8" {...stroke} />
          <Rect x="17" y="7" width="2.5" height="10" rx="0.8" {...stroke} />
          <Line x1="2.5" y1="9.5" x2="2.5" y2="14.5" {...stroke} />
          <Line x1="21.5" y1="9.5" x2="21.5" y2="14.5" {...stroke} />
        </>
      ) : null}

      {kind === 'dumbbell' ? (
        <>
          <Line x1="7.5" y1="12" x2="16.5" y2="12" {...stroke} />
          <Rect x="4" y="8" width="3.5" height="8" rx="1" {...stroke} />
          <Rect x="16.5" y="8" width="3.5" height="8" rx="1" {...stroke} />
        </>
      ) : null}

      {kind === 'cable' ? (
        <>
          <Line x1="5" y1="4" x2="19" y2="4" {...stroke} />
          <Circle cx="12" cy="7.5" r="2" {...stroke} />
          <Line x1="12" y1="9.5" x2="12" y2="16.5" {...stroke} />
          <Line x1="8" y1="16.5" x2="16" y2="16.5" {...stroke} />
          <Line x1="8" y1="16.5" x2="8" y2="19.5" {...stroke} />
          <Line x1="16" y1="16.5" x2="16" y2="19.5" {...stroke} />
        </>
      ) : null}

      {kind === 'kettlebell' ? (
        <>
          <Path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" {...stroke} />
          <Path d="M6 12.5a6 6 0 1 1 12 0c0 3.3-2 6.5-6 6.5s-6-3.2-6-6.5Z" {...stroke} />
        </>
      ) : null}

      {kind === 'machine' ? (
        <>
          <Rect x="5" y="4" width="14" height="16" rx="2" {...stroke} />
          <Line x1="9" y1="8.5" x2="15" y2="8.5" {...stroke} />
          <Line x1="9" y1="12" x2="15" y2="12" {...stroke} />
          <Line x1="9" y1="15.5" x2="15" y2="15.5" {...stroke} />
        </>
      ) : null}

      {kind === 'plate' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...stroke} />
          <Circle cx="12" cy="12" r="2.5" {...stroke} />
        </>
      ) : null}

      {kind === 'resistance_band' ? (
        <>
          <Path d="M5 17c2-7 12-7 14-10" {...stroke} />
          <Path d="M5 17c2 2.5 12 2.5 14-10" {...stroke} />
        </>
      ) : null}

      {kind === 'suspension' ? (
        <>
          <Line x1="12" y1="3" x2="7.5" y2="15" {...stroke} />
          <Line x1="12" y1="3" x2="16.5" y2="15" {...stroke} />
          <Path d="M5.5 15h4v3.5a2 2 0 0 1-4 0V15Z" {...stroke} />
          <Path d="M14.5 15h4v3.5a2 2 0 0 1-4 0V15Z" {...stroke} />
        </>
      ) : null}

      {kind === 'none' ? (
        <>
          <Circle cx="12" cy="5.5" r="2.2" {...stroke} />
          <Path d="M7.5 11.5 12 9.5l4.5 2" {...stroke} />
          <Line x1="12" y1="9.5" x2="12" y2="15" {...stroke} />
          <Path d="M9 20.5 12 15l3 5.5" {...stroke} />
        </>
      ) : null}

      {kind === 'other' ? (
        <>
          <Circle cx="12" cy="12" r="8" {...stroke} />
          <Circle cx="9" cy="12" r="1" fill={iconColor} />
          <Circle cx="12" cy="12" r="1" fill={iconColor} />
          <Circle cx="15" cy="12" r="1" fill={iconColor} />
        </>
      ) : null}
    </Svg>
  );
}
