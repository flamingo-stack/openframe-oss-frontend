'use client';

import { ModalV2 } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { HeldEmailRow } from './held-email-row';
import { ReleaseHeldEmailForm, type ReleaseHeldEmailFormProps } from './release-held-email-form';

interface ReleaseHeldEmailDialogProps extends Omit<ReleaseHeldEmailFormProps, 'email'> {
  /** The held email to create a ticket from; null: closed. */
  email: HeldEmailRow | null;
}

/**
 * Create Ticket from a held email (contract part D, F72, F73): the customer the ticket goes to and, when the person is
 * in the customer's directory, who asked. The suggested person ("Create as {person}") and their customer are picked
 * already. The ticket takes the mailbox's default status and assignee. Not drawn in Figma: built from the design
 * system's modal and pickers.
 */
export function ReleaseHeldEmailDialog({ email, onClose, onRelease, releasing }: ReleaseHeldEmailDialogProps) {
  return (
    <ModalV2 isOpen={!!email} onClose={onClose} className="text-left md:max-w-[600px]">
      {email && (
        <ReleaseHeldEmailForm
          key={email.id}
          email={email}
          onClose={onClose}
          onRelease={onRelease}
          releasing={releasing}
        />
      )}
    </ModalV2>
  );
}
