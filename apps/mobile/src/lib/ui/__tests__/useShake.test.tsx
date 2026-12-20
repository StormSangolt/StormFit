import { act, renderHook } from '@testing-library/react-native';
import { withSequence, withTiming } from 'react-native-reanimated';

import { useShake } from '@/lib/ui';

describe('useShake (#171)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Given useShake, when shake() is called, then the element moves ±6 px over about 300 ms and ends at 0', async () => {
    const { result } = await renderHook(() => useShake());
    expect(result.current.style).toEqual({ transform: [{ translateX: 0 }] });

    act(() => {
      result.current.shake();
    });

    expect(withSequence).toHaveBeenCalledTimes(1);
    const calls = (withTiming as jest.Mock).mock.calls;
    expect(calls.map(([value]) => value)).toEqual([6, -6, 6, -6, 6, 0]);
    const totalMs = calls.reduce((sum, [, config]) => sum + config.duration, 0);
    expect(totalMs).toBe(300);
    expect(calls.every(([, config]) => config.duration === 50)).toBe(true);
  });
});
