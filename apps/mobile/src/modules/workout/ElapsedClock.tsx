/** Text that shows time elapsed since a start and ticks every second. */
import { useEffect, useState } from 'react';
import { type StyleProp, Text, type TextStyle } from 'react-native';

import { formatElapsed } from './format';

/** Time since `from`, ticking every second. */
export function ElapsedClock({ from, style }: { from: Date; style?: StyleProp<TextStyle> }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Text style={style}>{formatElapsed(from, now)}</Text>;
}
