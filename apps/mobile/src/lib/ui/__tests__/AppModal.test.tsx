import { act, render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

const { AppModal, MODAL_CLOSE_MS, resetModalGate } =
  jest.requireActual<typeof import('@/lib/ui/AppModal')>('@/lib/ui/AppModal');

const sheet = (name: string) => (
  <AppModal key={name} transparent>
    <Text>{name}</Text>
  </AppModal>
);

describe('AppModal: one modal opens as another closes (#301)', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-25T18:00:00.000Z') });
    resetModalGate();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('Given an iPhone and nothing closing, when a modal opens, then it shows at once', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(sheet('menu'));
    expect(screen.getByText('menu')).toBeTruthy();
  });

  it('Given an iPhone, when a sheet closes and the next opens in the same update, then the next waits for the closing animation', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(sheet('unfinished sets'));
    await screen.rerender(sheet('summary'));
    expect(screen.queryByText('summary')).toBeNull();
    await act(async () => jest.advanceTimersByTime(MODAL_CLOSE_MS - 1));
    expect(screen.queryByText('summary')).toBeNull();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.getByText('summary')).toBeTruthy();
  });

  it('Given an iPhone, when a waiting modal is closed before it was shown, then it never opens', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(sheet('unfinished sets'));
    await screen.rerender(sheet('summary'));
    await screen.rerender(<Text>workout</Text>);
    await act(async () => jest.advanceTimersByTime(MODAL_CLOSE_MS));
    expect(screen.queryByText('summary')).toBeNull();
  });

  it('Given Android, when a sheet closes and the next opens, then the next shows at once', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(sheet('unfinished sets'));
    await screen.rerender(sheet('summary'));
    expect(screen.getByText('summary')).toBeTruthy();
  });
});
