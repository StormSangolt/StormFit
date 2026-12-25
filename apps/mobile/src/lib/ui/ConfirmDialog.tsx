/** App-styled confirmation dialog, and the imperative `confirm()` / `choose()` that open it. */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

import { AppModal } from './AppModal';
import { PRESSED } from './motion';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  /** Omit to show a single-button message dialog. */
  cancelLabel?: string;
  destructive?: boolean;
  /** A second, non-destructive action. With it the buttons are stacked, so long labels fit. */
  alternativeLabel?: string;
}

export type ConfirmChoice = 'confirm' | 'alternative' | 'cancel';

export interface ConfirmDialogProps extends ConfirmOptions {
  onConfirm: () => void;
  onAlternative?: () => void;
  onCancel: () => void;
}

/**
 * App-styled confirmation dialog (#166): centered card over a dim backdrop.
 * Tapping the backdrop or pressing Android back cancels, like «Avbryt».
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  alternativeLabel,
  onConfirm,
  onAlternative,
  onCancel,
}: ConfirmDialogProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const cancelButton = cancelLabel
    ? {
        testID: 'confirm-dialog-cancel',
        label: cancelLabel,
        onPress: onCancel,
        background: colors.neutral,
        color: colors.neutralText,
      }
    : null;
  const confirmButton = {
    testID: 'confirm-dialog-confirm',
    label: confirmLabel,
    onPress: onConfirm,
    background: destructive ? colors.danger : colors.primary,
    color: destructive ? colors.surface : colors.onPrimary,
  };
  const alternativeButton = alternativeLabel
    ? {
        testID: 'confirm-dialog-alternative',
        label: alternativeLabel,
        onPress: onAlternative,
        background: colors.primary,
        color: colors.onPrimary,
      }
    : null;

  return (
    <AppModal testID="confirm-dialog-modal" transparent animationType="fade" visible onRequestClose={onCancel}>
      <View style={styles.backdrop} testID="confirm-dialog">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessible={false}
          testID="confirm-dialog-backdrop"
        />
        <View style={styles.dialog} accessibilityViewIsModal accessibilityRole="alert">
          <Text style={styles.title} testID="confirm-dialog-title">
            {title}
          </Text>
          <Text style={styles.message} testID="confirm-dialog-message">
            {message}
          </Text>
          <View style={[styles.actions, alternativeLabel ? styles.stacked : null]}>
            {(alternativeLabel
              ? [alternativeButton, confirmButton, cancelButton]
              : [cancelButton, confirmButton]
            ).map((button) =>
              button ? (
                <Pressable
                  key={button.testID}
                  testID={button.testID}
                  accessibilityRole="button"
                  onPress={button.onPress}
                  style={({ pressed }) => [
                    styles.button,
                    alternativeLabel ? null : styles.inRow,
                    { backgroundColor: button.background },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.buttonText, { color: button.color }]}>{button.label}</Text>
                </Pressable>
              ) : null,
            )}
          </View>
        </View>
      </View>
    </AppModal>
  );
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (choice: ConfirmChoice) => void;
}

let queue: PendingConfirm[] = [];
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** Opens the app-styled dialog and resolves with the tapped action; backdrop and back are 'cancel'. */
export function choose(options: ConfirmOptions): Promise<ConfirmChoice> {
  return new Promise((resolve) => {
    queue.push({ ...options, resolve });
    notify();
  });
}

/** Opens the app-styled confirmation and resolves true for confirm, false for cancel/backdrop/back. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return choose(options).then((choice) => choice === 'confirm');
}

/** Mount once near the app root so imperative `confirm()` can render the dialog. */
export function ConfirmDialogHost() {
  const [current, setCurrent] = useState<PendingConfirm | null>(() => queue[0] ?? null);

  useEffect(() => {
    const sync = () => setCurrent(queue[0] ?? null);
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
      if (listeners.size === 0 && queue.length > 0) {
        const pending = queue;
        queue = [];
        for (const item of pending) item.resolve('cancel');
      }
    };
  }, []);

  if (!current) return null;

  const settle = (choice: ConfirmChoice) => {
    const head = queue.shift();
    head?.resolve(choice);
    notify();
  };

  return (
    <ConfirmDialog
      title={current.title}
      message={current.message}
      confirmLabel={current.confirmLabel}
      cancelLabel={current.cancelLabel}
      destructive={current.destructive}
      alternativeLabel={current.alternativeLabel}
      onConfirm={() => settle('confirm')}
      onAlternative={() => settle('alternative')}
      onCancel={() => settle('cancel')}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.section,
      backgroundColor: colors.backdrop,
    },
    dialog: {
      width: '100%',
      maxWidth: 360,
      padding: spacing.section,
      gap: 10,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
    },
    message: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textMuted,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 8,
    },
    stacked: {
      flexDirection: 'column',
    },
    inRow: {
      flex: 1,
    },
    button: {
      minHeight: 52,
      paddingVertical: 14,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: {
      fontSize: 16,
      fontWeight: '700',
      textAlign: 'center',
    },
    pressed: PRESSED,
  });
