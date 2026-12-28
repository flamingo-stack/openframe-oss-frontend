'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CustomerEmailMailbox } from './customer-email-api';

interface MailboxSelectProps {
  mailboxes: readonly CustomerEmailMailbox[];
  /** The chosen `Mailbox.id`, '' while there is none. */
  value: string;
  onChange: (mailboxId: string) => void;
  disabled: boolean;
}

/** From: every connected mailbox in the server's order, those that cannot send greyed. */
export function MailboxSelect({ mailboxes, value, onChange, disabled }: MailboxSelectProps) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger label="From" aria-label="From" labelVariant="large">
        <SelectValue placeholder="Choose a mailbox" />
      </SelectTrigger>
      <SelectContent>
        {mailboxes.map(mailbox => (
          <SelectItem key={mailbox.id} value={mailbox.id} disabled={!mailbox.canSend}>
            {mailbox.address}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
