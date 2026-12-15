'use client';

import {
  Button,
  ModalV2,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ComponentProps, ReactNode } from 'react';

interface MdmDialogAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/**
 * The frame of the device's MDM modals (Lock, Wipe, How to unlock, the recovery key): a title, grey caption text with
 * whatever goes beside it, then two equal buttons. Not `ConfirmDialog`: these frames draw the body as captions, not
 * `text-h4`, and put an alert or an input under it.
 */
export function MdmDialog({
  open,
  onClose,
  title,
  children,
  secondary,
  primary,
  pending = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** The left button; Cancel, closing the dialog, unless given. */
  secondary?: MdmDialogAction;
  primary: MdmDialogAction & { variant: NonNullable<ComponentProps<typeof Button>['variant']> };
  /**
   * The primary action is on its way: its button spins and the user can't close the dialog until it answers (Cancel is
   * greyed; Escape, the backdrop and the close button are ignored), as the lib's own confirmation modals do.
   */
  pending?: boolean;
}) {
  return (
    <ModalV2 isOpen={open} onClose={pending ? () => {} : onClose} className="text-left md:max-w-[600px]">
      <ModalV2Header>
        <ModalV2Title>{title}</ModalV2Title>
      </ModalV2Header>
      <div className="flex flex-col gap-[var(--spacing-system-m)]">{children}</div>
      <ModalV2Footer>
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={secondary?.onClick ?? onClose}
          disabled={pending || secondary?.disabled}
        >
          {secondary?.label ?? 'Cancel'}
        </Button>
        <Button
          type="button"
          variant={primary.variant}
          className="flex-1"
          onClick={primary.onClick}
          disabled={primary.disabled}
          loading={pending}
        >
          {primary.label}
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}

/** The modals' body text. */
export function MdmDialogText({ children }: { children: ReactNode }) {
  return <p className="text-ods-text-secondary text-h6">{children}</p>;
}
