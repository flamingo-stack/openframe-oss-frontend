'use client';

import { Button, ModalV2Footer } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface InstallUpdatesFooterProps {
  confirmLabel: string;
  onClose: () => void;
  /** Absent while the preview is read: the confirm button is drawn, locked. */
  onConfirm?: () => void;
  disabled?: boolean;
  busy?: boolean;
}

/** Cancel and the confirm button, the same while the preview loads and once it is read. */
export function InstallUpdatesFooter({ confirmLabel, onClose, onConfirm, disabled, busy }: InstallUpdatesFooterProps) {
  return (
    <ModalV2Footer>
      <Button variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="accent" onClick={onConfirm} disabled={!onConfirm || disabled || busy} loading={busy}>
        {confirmLabel}
      </Button>
    </ModalV2Footer>
  );
}
