'use client';

import { Button, ModalV2Footer } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface TurnOnForAllFooterProps {
  onClose: () => void;
  /** Absent while the preview is read: the button is drawn, locked. */
  onConfirm?: () => void;
  disabled?: boolean;
  busy?: boolean;
}

/** Cancel and Turn On for All, the same while the preview loads and once it is read. */
export function TurnOnForAllFooter({ onClose, onConfirm, disabled, busy }: TurnOnForAllFooterProps) {
  return (
    <ModalV2Footer>
      <Button variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="accent" onClick={onConfirm} disabled={!onConfirm || disabled || busy} loading={busy}>
        Turn On for All
      </Button>
    </ModalV2Footer>
  );
}
