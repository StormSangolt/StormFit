import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { resolveTheme } from '@/lib/theme';
import { choose, confirm, ConfirmDialog, ConfirmDialogHost } from '@/lib/ui';

describe('ConfirmDialog (#322)', () => {
  it('Given a destructive ConfirmDialog, when tapping confirm, cancel, backdrop, or Android back, then the matching callback fires', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    await render(
      <ConfirmDialog
        title="Slette økten?"
        message="Økten fjernes permanent."
        confirmLabel="Slett økt"
        cancelLabel="Avbryt"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Slette økten?');
    expect(screen.getByTestId('confirm-dialog-message').props.children).toBe('Økten fjernes permanent.');

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('confirm-dialog-backdrop', { includeHiddenElements: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);

    await fireEvent(screen.getByTestId('confirm-dialog-modal', { includeHiddenElements: true }), 'requestClose');
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it('Given a non-destructive ConfirmDialog without cancelLabel, when rendered, then only the confirm button is shown', async () => {
    const onConfirm = jest.fn();

    await render(
      <ConfirmDialog
        title="Rett opp verdiene"
        message="Sjekk vekt og reps."
        confirmLabel="OK"
        onConfirm={onConfirm}
        onCancel={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('confirm-dialog-cancel')).toBeNull();
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('Given ConfirmDialogHost, when confirm() is called, then confirming resolves true and canceling resolves false', async () => {
    await render(<ConfirmDialogHost />);

    let firstResult: boolean | undefined;
    await act(async () => {
      void confirm({
        title: 'Forkaste økten?',
        message: 'Alt du logget fjernes.',
        confirmLabel: 'Forkast',
        cancelLabel: 'Avbryt',
        destructive: true,
      }).then((v) => {
        firstResult = v;
      });
    });

    expect(screen.getByText('Forkaste økten?')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    });
    expect(firstResult).toBe(true);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();

    let secondResult: boolean | undefined;
    await act(async () => {
      void confirm({
        title: 'Slette rutinen?',
        message: 'Rutinen slettes.',
        confirmLabel: 'Slett',
        cancelLabel: 'Avbryt',
        destructive: true,
      }).then((v) => {
        secondResult = v;
      });
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-backdrop', { includeHiddenElements: true }));
    });
    expect(secondResult).toBe(false);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Given a dialog with an alternative, when each button or the backdrop is tapped, then choose() resolves that choice', async () => {
    await render(<ConfirmDialogHost />);
    const picks: string[] = [];
    for (const testID of ['confirm-dialog-confirm', 'confirm-dialog-alternative', 'confirm-dialog-cancel', 'confirm-dialog-backdrop']) {
      await act(async () => {
        void choose({
          title: 'Du har en pågående økt',
          message: 'Fortsett den, eller start en ny.',
          confirmLabel: 'Start ny økt',
          alternativeLabel: 'Fortsett pågående økt',
          cancelLabel: 'Avbryt',
          destructive: true,
        }).then((choice) => picks.push(choice));
      });
      await act(async () => {
        fireEvent.press(screen.getByTestId(testID, { includeHiddenElements: true }));
      });
    }
    expect(picks).toEqual(['confirm', 'alternative', 'cancel', 'cancel']);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Given a destructive dialog, when shown, then both buttons are at least 48 dp high and equally wide, and the dangerous one is filled (#77)', async () => {
    await render(
      <ConfirmDialog
        title="Slette økten?"
        message="Økten fjernes permanent."
        confirmLabel="Slett økt"
        cancelLabel="Avbryt"
        destructive
        onConfirm={jest.fn()}
        onCancel={jest.fn()}
      />,
    );

    const cancel = StyleSheet.flatten(screen.getByTestId('confirm-dialog-cancel').props.style);
    const danger = StyleSheet.flatten(screen.getByTestId('confirm-dialog-confirm').props.style);
    for (const style of [cancel, danger]) {
      expect(style.minHeight).toBeGreaterThanOrEqual(48);
      expect(style.flex).toBe(1);
    }
    expect(danger.backgroundColor).toBe(resolveTheme('light', null, 'blue').colors.danger);
    expect(cancel.backgroundColor).not.toBe(danger.backgroundColor);
  });
});
