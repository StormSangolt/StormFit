import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  /** Omit to show a single-button message dialog. */
  cancelLabel?: string;
  destructive?: boolean;
}

export interface ConfirmDialogProps extends ConfirmOptions {
  onConfirm: () => void;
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
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal testID="confirm-dialog-modal" transparent animationType="fade" visible onRequestClose={onCancel}>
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
          <View style={styles.actions}>
            {cancelLabel ? (
              <Pressable
                testID="confirm-dialog-cancel"
                accessibilityRole="button"
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.button,
                  { backgroundColor: colors.neutral },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.buttonText, { color: colors.neutralText }]}>{cancelLabel}</Text>
              </Pressable>
            ) : null}
            <Pressable
              testID="confirm-dialog-confirm"
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: destructive ? colors.dangerSoft : colors.primary },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.buttonText, { color: destructive ? colors.danger : colors.onPrimary }]}>
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

let queue: PendingConfirm[] = [];
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** Opens the app-styled confirmation and resolves true for confirm, false for cancel/backdrop/back. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    queue.push({ ...options, resolve });
    notify();
  });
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
        for (const item of pending) item.resolve(false);
      }
    };
  }, []);

  if (!current) return null;

  const settle = (confirmed: boolean) => {
    const head = queue.shift();
    head?.resolve(confirmed);
    notify();
  };

  return (
    <ConfirmDialog
      title={current.title}
      message={current.message}
      confirmLabel={current.confirmLabel}
      cancelLabel={current.cancelLabel}
      destructive={current.destructive}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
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
    button: {
      flex: 1,
      minHeight: 46,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: {
      fontSize: 15,
      fontWeight: '700',
    },
    pressed: { opacity: 0.8 },
  });
