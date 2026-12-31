/** The picture of a workout: a weather map with the wind it blew, its figures and exercises. One SVG, so it can be saved as an image. */
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { fonts } from '@/lib/fonts';
import { isobarPaths, STORM_WORKOUTS } from '@/lib/isobars';
import type { ThemeColors } from '@/lib/theme';
import { WindBarbSign } from '@/lib/ui';

import { type ShareCardContent, titleSize } from './shareContent';

/** The picture in its own units, which are also its pixels when it is saved: 4:5, as social feeds show it. */
export const SHARE_WIDTH = 1080;
export const SHARE_HEIGHT = 1350;
const EDGE = 84;
/** From one exercise to the next. */
const ROW = 80;
/** The card with exercises stands on the bottom edge and grows upwards; what is over it follows, so few exercises leave more sky. */
const CARD_EDGE = EDGE - 40;

interface Props {
  content: ShareCardContent;
  date: string;
  colors: ThemeColors;
  /** Shown width; the height follows. */
  width: number;
  ref?: Ref<Svg>;
}

export function ShareCard({ content, date, colors, width, ref }: Props) {
  const { t } = useTranslation('workout');
  const map = isobarPaths(content.step / STORM_WORKOUTS);
  const rows = content.exercises.length + (content.more > 0 ? 1 : 0);
  const cardHeight = rows === 0 ? 0 : rows * ROW + 72;
  const cardTop = SHARE_HEIGHT - CARD_EDGE - cardHeight;
  const firstRow = cardTop + 90;
  const figures = [
    { label: t('field.duration'), value: content.duration, x: EDGE },
    { label: t('active.volumeLabel'), value: content.volume, x: 400 },
    { label: t('active.setsLabel'), value: content.sets, x: 830 },
  ];
  return (
    <Svg
      ref={ref}
      width={width}
      height={(width * SHARE_HEIGHT) / SHARE_WIDTH}
      viewBox={`0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}`}
    >
      <Rect x={0} y={0} width={SHARE_WIDTH} height={SHARE_HEIGHT} fill={colors.background} />
      <G transform="translate(0 -190) scale(1.5)">
        <Path d={map.thin} stroke={colors.text} strokeOpacity={0.15} strokeWidth={1.4} fill="none" />
        <Path d={map.heavy} stroke={colors.text} strokeOpacity={0.28} strokeWidth={2.2} fill="none" />
      </G>

      <SvgText x={EDGE} y={122} fill={colors.text} fontSize={36} fontFamily={fonts.wide}>
        StormFit
      </SvgText>
      <SvgText x={SHARE_WIDTH - EDGE} y={122} textAnchor="end" fill={colors.textMuted} fontSize={34} fontFamily={fonts.medium}>
        {date}
      </SvgText>

      <G transform={`translate(${EDGE - 16} 178) scale(4.6)`}>
        <WindBarbSign step={content.step} color={colors.primary} />
      </G>
      <SvgText x={EDGE + 150} y={266} fill={colors.primary} fontSize={46} fontFamily={fonts.wide}>
        {t(`wind.${content.step}`, { ns: 'common' })}
      </SvgText>

      {/* Set from the bottom line, so a title of one line sits right above the figures. */}
      {content.title.map((line, i) => (
        <SvgText key={i} x={EDGE} y={cardTop - 238 - (content.title.length - 1 - i) * 92} fill={colors.text} fontSize={titleSize(content.title)} fontFamily={fonts.wide} letterSpacing={-2}>
          {line}
        </SvgText>
      ))}

      {figures.map(({ label, value, x }) => (
        <G key={label}>
          <SvgText x={x} y={cardTop - 130} fill={colors.textMuted} fontSize={32} fontFamily={fonts.medium}>
            {label}
          </SvgText>
          <SvgText x={x} y={cardTop - 70} fill={colors.text} fontSize={52} fontFamily={fonts.wide} letterSpacing={-1}>
            {value}
          </SvgText>
        </G>
      ))}

      {rows > 0 ? <Rect x={CARD_EDGE} y={cardTop} width={SHARE_WIDTH - 2 * CARD_EDGE} height={cardHeight} rx={56} fill={colors.surface} /> : null}
      {content.exercises.map((exercise, i) => (
        <G key={exercise.id}>
          <SvgText x={EDGE} y={firstRow + i * ROW} fill={colors.text} fontSize={36} fontFamily={fonts.semiBold}>
            {exercise.name}
          </SvgText>
          <SvgText x={SHARE_WIDTH - EDGE} y={firstRow + i * ROW} textAnchor="end" fill={colors.primary} fontSize={36} fontFamily={fonts.bold}>
            {exercise.best}
          </SvgText>
        </G>
      ))}
      {content.more > 0 ? (
        <SvgText x={EDGE} y={firstRow + content.exercises.length * ROW} fill={colors.textMuted} fontSize={34} fontFamily={fonts.medium}>
          {t('share.more', { count: content.more })}
        </SvgText>
      ) : null}
    </Svg>
  );
}
