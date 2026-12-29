'use client';

import { type ActionRequirement, Button, ModalV2Footer } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

interface ModalConfirmFooterProps {
  confirmLabel: string;
  onClose: () => void;
  /** Absent while the preview is read: the confirm button is drawn, locked. */
  onConfirm?: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** What confirming needs besides the page's own access: unmet, the button is disabled with the reason. */
  requires?: ActionRequirement;
}

/** An OS & Updates modal's Cancel and confirm button, the same while its preview loads and once it is read. */
export function ModalConfirmFooter({
  confirmLabel,
  onClose,
  onConfirm,
  disabled,
  busy,
  requires,
}: ModalConfirmFooterProps) {
  const unmet = isUnmet(requires);
  return (
    <ModalV2Footer>
      <Button variant="outline" onClick={onClose} className="flex-1">
        Cancel
      </Button>
      <RequirementTooltip requires={requires} className="flex-1">
        <Button
          variant="accent"
          onClick={onConfirm}
          disabled={!onConfirm || disabled || busy || unmet}
          loading={busy}
          className="flex-1"
        >
          {confirmLabel}
        </Button>
      </RequirementTooltip>
    </ModalV2Footer>
  );
}
