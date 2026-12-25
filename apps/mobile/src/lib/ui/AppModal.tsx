/** React Native's `Modal`, made safe to open right after another one closes on iOS. Use it instead of `Modal`. */
import { useLayoutEffect, useState } from 'react';
import { Modal, type ModalProps, Platform } from 'react-native';

/** iOS's closing animation, with some room to spare. */
export const MODAL_CLOSE_MS = 500;

let closedAt = -Infinity;

/** Forgets the last closed modal, so one test does not delay the next. */
export function resetModalGate(): void {
  closedAt = -Infinity;
}

/**
 * iOS refuses to present a modal while another one is closing, and React Native never tries again: the new one
 * stays invisible (#301). So on iOS a modal waits until the previous one is gone. Android opens it at once.
 */
export function AppModal(props: ModalProps) {
  return Platform.OS === 'ios' ? <QueuedModal {...props} /> : <Modal {...props} />;
}

function QueuedModal({ visible = true, ...props }: ModalProps) {
  const [ready, setReady] = useState(false);

  // Layout effects: a modal closed in the same update has already run its cleanup when this one asks.
  useLayoutEffect(() => {
    if (!visible) return;
    const wait = closedAt + MODAL_CLOSE_MS - Date.now();
    let opened = false;
    const open = () => {
      opened = true;
      setReady(true);
    };
    const timer = wait > 0 ? setTimeout(open, Math.min(wait, MODAL_CLOSE_MS)) : null;
    if (timer === null) open();
    return () => {
      if (timer !== null) clearTimeout(timer);
      if (opened) closedAt = Date.now();
      setReady(false);
    };
  }, [visible]);

  return <Modal {...props} visible={visible && ready} />;
}
