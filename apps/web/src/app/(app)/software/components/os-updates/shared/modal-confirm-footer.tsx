'use client';

import { Button, ModalV2Footer } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface ModalConfirmFooterProps {
  confirmLabel: string;
  onClose: () => void;
  /** Absent while the preview is read: the confirm button is drawn, locked. */
  onConfirm?: () => void;
  disabled?: boolean;
  busy?: boolean;
}

/** An OS & Updates modal's Cancel and confirm button, the same while its preview loads and once it is read. */
export function ModalConfirmFooter({ confirmLabel, onClose, onConfirm, disabled, busy }: ModalConfirmFooterProps) {
  return (
    <ModalV2Footer>
      <Button variant="outline" onClick={onClose} className="flex-1">
        Cancel
      </Button>
      <Button
        variant="accent"
        onClick={onConfirm}
        disabled={!onConfirm || disabled || busy}
        loading={busy}
        className="flex-1"
      >
        {confirmLabel}
      </Button>
    </ModalV2Footer>
  );
}
