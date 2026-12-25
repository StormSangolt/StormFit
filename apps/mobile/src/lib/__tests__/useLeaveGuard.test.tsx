import { act, renderHook } from '@testing-library/react-native';

import { useLeaveGuard } from '@/lib/useLeaveGuard';

const mockBack = jest.fn();
const mockDisable = jest.fn();
let mockPrevent = false;
let mockLeave: ((options: { repeat: () => void }) => void) | undefined;

jest.mock('@/lib/navigation', () => ({ safeBack: () => mockBack() }));
jest.mock('expo-router', () => ({
  usePreventRemove: (prevent: boolean, callback: typeof mockLeave) => {
    mockPrevent = prevent;
    mockLeave = callback;
    return mockDisable;
  },
}));

describe('Leaving a screen with unsaved edits (#301)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('Given unsaved edits, when I swipe back, then the screen asks and leaves only after I confirm', async () => {
    const { result } = await renderHook(() => useLeaveGuard());
    expect(mockPrevent).toBe(false);
    await act(async () => result.current.onUnsavedChange(true));
    expect(mockPrevent).toBe(true);

    let confirm: (() => void) | undefined;
    result.current.cancelRef.current = (proceed) => {
      confirm = proceed;
    };
    const repeat = jest.fn();
    await act(async () => mockLeave!({ repeat }));
    expect(repeat).not.toHaveBeenCalled();
    expect(mockPrevent).toBe(true);

    await act(async () => confirm!());
    expect(repeat).toHaveBeenCalledTimes(1);
    expect(mockPrevent).toBe(false);
  });

  it('Given unsaved edits that were just saved, when the screen closes itself, then it goes back without asking', async () => {
    const { result } = await renderHook(() => useLeaveGuard());
    await act(async () => result.current.onUnsavedChange(true));
    await act(async () => result.current.close());
    expect(mockDisable).toHaveBeenCalledTimes(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPrevent).toBe(false);
  });
});
