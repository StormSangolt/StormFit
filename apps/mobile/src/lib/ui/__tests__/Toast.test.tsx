import { act, render, screen } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';

import { notify } from '@/lib/ErrorView';
import { clearToast, ModalToastHost, TOAST_DURATION_MS, ToastHost } from '@/lib/ui';

describe.each(['ios', 'android'] as const)('Short messages on %s (#301)', (os) => {
  let platform: jest.ReplaceProperty<typeof Platform.OS>;
  beforeEach(() => {
    jest.useFakeTimers();
    platform = jest.replaceProperty(Platform, 'OS', os);
  });
  afterEach(async () => {
    await act(async () => clearToast());
    platform.restore();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('Given the app is open, when a message comes, then it shows and goes away without a dialog to close', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<ToastHost />);
    expect(screen.queryByTestId('toast')).toBeNull();

    await act(async () => notify('Økt lagret'));
    expect(screen.getByTestId('toast-message').props.children).toBe('Økt lagret');
    expect(alert).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS));
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('Given a sheet is open, when a message comes, then it shows exactly once', async () => {
    await render(
      <>
        <ToastHost />
        <ModalToastHost />
      </>,
    );
    await act(async () => notify('Noe gikk galt'));
    expect(screen.getAllByTestId('toast-message')).toHaveLength(1);
  });

  it('Given a message shows, when a new one comes, then the new one gets its full time', async () => {
    await render(<ToastHost />);
    await act(async () => notify('Første'));
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 100));
    await act(async () => notify('Andre'));
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 100));
    expect(screen.getByTestId('toast-message').props.children).toBe('Andre');
  });
});
