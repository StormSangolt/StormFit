import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/lib/theme';

import { type Equipment, equipmentTypes } from './search';

export interface EquipmentIconProps {
  /** Hevy equipment key (null/undefined maps to bodyweight `none`). */
  equipment: string | null | undefined;
  size?: number;
  /** Defaults to the theme's muted text color. */
  color?: string;
}

const KNOWN_EQUIPMENT: ReadonlySet<string> = new Set<string>(equipmentTypes);

/** Normalizes nullable/unknown equipment values to one of the known Equipment keys. */
export function normalizeEquipment(equipment: string | null | undefined): Equipment {
  if (!equipment) return 'none';
  if (KNOWN_EQUIPMENT.has(equipment)) return equipment as Equipment;
  return 'other';
}

/**
 * Solid 24x24 SVG icon for each equipment category: filled shapes, so it is still clear at badge size.
 * Original vector artwork created for StormFit (100% offline).
 */
export function EquipmentIcon({ equipment, size = 16, color }: EquipmentIconProps) {
  const theme = useTheme();
  const iconColor = color ?? theme.colors.textMuted;
  const kind = normalizeEquipment(equipment);
  const fill = { fill: iconColor };
  const line = (strokeWidth: number) => ({
    stroke: iconColor,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  });

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`equipment-icon-${kind}`}>
      {kind === 'barbell' ? (
        <>
          <Rect x="1" y="11" width="22" height="2" rx="1" {...fill} />
          <Rect x="2.8" y="8" width="2.4" height="8" rx="1" {...fill} />
          <Rect x="6" y="5" width="3" height="14" rx="1.2" {...fill} />
          <Rect x="15" y="5" width="3" height="14" rx="1.2" {...fill} />
          <Rect x="18.8" y="8" width="2.4" height="8" rx="1" {...fill} />
        </>
      ) : null}

      {kind === 'dumbbell' ? (
        <>
          <G transform="rotate(-45 12 12)">
            <Rect x="7" y="10.6" width="10" height="2.8" {...fill} />
            <Rect x="1.4" y="8" width="2.6" height="8" rx="1.1" {...fill} />
            <Rect x="4.7" y="5.8" width="3.8" height="12.4" rx="1.4" {...fill} />
            <Rect x="15.5" y="5.8" width="3.8" height="12.4" rx="1.4" {...fill} />
            <Rect x="20" y="8" width="2.6" height="8" rx="1.1" {...fill} />
          </G>
        </>
      ) : null}

      {kind === 'cable' ? (
        <>
          {/* A tower with a pulley, the cable and a handle. */}
          <Path d="M4.5 21V3H15M2 21h6" {...line(2.2)} />
          <Circle cx="16" cy="4.6" r="2.8" {...fill} />
          <Path d="M16 7v6" {...line(1.6)} />
          <Path d="M16 13l-4.2 7h8.4Z" {...line(2.2)} />
        </>
      ) : null}

      {kind === 'kettlebell' ? (
        <>
          <Path d="M8.3 11 7.4 5.9A2.4 2.4 0 0 1 9.8 3h4.4a2.4 2.4 0 0 1 2.4 2.9L15.7 11" {...line(2.6)} />
          <Path d="M12 8.5a7 7 0 0 0-4.6 12.3c.5.45 1 .7 1.7.7h5.8c.7 0 1.2-.25 1.7-.7A7 7 0 0 0 12 8.5Z" {...fill} />
        </>
      ) : null}

      {kind === 'machine' ? (
        <>
          {/* A seat beside a weight stack. */}
          <Path d="M3.5 6v8.5H10M6.7 14.5V21M3 21h7.5" {...line(2.6)} />
          <Path d="M13.5 21V3h8v18Z" {...line(1.8)} />
          <Rect x="15.5" y="10" width="4" height="2" {...fill} />
          <Rect x="15.5" y="13.2" width="4" height="2" {...fill} />
          <Rect x="15.5" y="16.4" width="4" height="2" {...fill} />
          <Path d="M17.5 4v6" {...line(1.4)} />
        </>
      ) : null}

      {kind === 'plate' ? (
        <>
          <Path
            fillRule="evenodd"
            d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 7.7a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6ZM12 4.3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM6.6 13.7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm10.8 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
            {...fill}
          />
        </>
      ) : null}

      {kind === 'resistance_band' ? (
        <>
          {/* A band hanging between two grips. */}
          <Path d="M3.5 6.5C9 6.5 6 19 12 19s3-12.5 8.5-12.5" {...line(2.2)} />
          <Path d="M3.5 3.5v6M20.5 3.5v6" {...line(3.4)} />
        </>
      ) : null}

      {kind === 'suspension' ? (
        <>
          {/* Two straps from one anchor, each with a handle. */}
          <Rect x="9" y="1.5" width="6" height="3" rx="1.2" {...fill} />
          <Path d="M12 4 6.2 14M12 4l5.8 10" {...line(1.8)} />
          <Path d="M6.2 14l-3.4 6.5h6.8ZM17.8 14l-3.4 6.5h6.8Z" {...line(2)} />
        </>
      ) : null}

      {kind === 'none' ? (
        <>
          <Circle cx="12" cy="4.5" r="2.9" {...fill} />
          <Path d="M4.5 9.8 12 11l7.5-1.2" {...line(2.6)} />
          <Path d="M12 11.5v3.5" {...line(5)} />
          <Path d="M11 15.5 8.8 21.5M13 15.5l2.2 6" {...line(2.8)} />
        </>
      ) : null}

      {kind === 'other' ? (
        <>
          {/* Four different shapes: anything else. */}
          <Circle cx="7" cy="7" r="4.3" {...fill} />
          <Rect x="13.2" y="2.8" width="8.4" height="8.4" rx="1.6" {...fill} />
          <Path d="M7 13.6l4 7.2H3Z" {...fill} stroke={iconColor} strokeWidth={1} strokeLinejoin="round" />
          <Path d="M17.4 13.6v7.6M13.6 17.4h7.6" {...line(2.8)} />
        </>
      ) : null}
    </Svg>
  );
}
