'use client';

import { TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface RemovePhoneButtonProps {
  /** The row's place in the form's `phones`. */
  index: number;
  disabled: boolean;
  onClick: () => void;
}

export function RemovePhoneButton({ index, disabled, onClick }: RemovePhoneButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={`Remove phone ${index + 1}`}
      leftIcon={<TrashIcon />}
      className="shrink-0 [&_svg]:!text-ods-error"
      onClick={onClick}
      disabled={disabled}
    />
  );
}
