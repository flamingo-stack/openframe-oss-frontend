'use client';

import { Input, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import type { CustomerEmailMailbox } from '@/app/(app)/incidents/customer-email/customer-email-api';
import { EmailUnavailable } from '@/app/(app)/incidents/customer-email/email-unavailable';
import { MailboxSelect } from '@/app/(app)/incidents/customer-email/mailbox-select';
import { useCustomerEmailOptions } from '@/app/(app)/incidents/customer-email/use-customer-email-options';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { OutboundEmailUnavailableReason } from '@/generated/schema-enums';

/**
 * The mailbox Send to Client emails from: the one picked while it can still send, else the server's suggestion. Only
 * the mailboxes decide whether an email can go: the read's own `available` also says no for a customer without
 * contacts, and here any address is allowed. A read that failed offers no mailbox.
 */
export function useSenderMailbox(organizationId: string) {
  const [pickedId, pick] = useState<string | null>(null);
  const { data, status, isFetching, refetch } = useCustomerEmailOptions(organizationId);
  const mailboxes = status === 'success' ? data.mailboxes : [];
  const sendable = mailboxes.filter(entry => entry.canSend);
  const mailbox = sendable.find(entry => entry.id === pickedId) ?? sendable.find(entry => entry.suggested);
  return {
    status,
    mailboxes,
    mailbox,
    severalCanSend: sendable.length > 1,
    someOfOtherCustomer: sendable.some(entry => entry.otherCustomer !== null),
    pick,
    reading: isFetching,
    reread: () => void refetch(),
  };
}

interface SendToClientFromProps {
  sender: ReturnType<typeof useSenderMailbox>;
  disabled: boolean;
}

/**
 * From, or in its place why no email can go. A choice only when several mailboxes can send. The server suggests a
 * mailbox set up for another customer when nothing closer can send, so From says whose it is: the client's answer goes
 * there. That line keeps its place while any of the choices needs it, so a pick moves nothing.
 */
export function SendToClientFrom({ sender, disabled }: SendToClientFromProps) {
  const { status, mailboxes, mailbox, severalCanSend, someOfOtherCustomer, pick, reread } = sender;
  if (status === 'error') {
    return <SectionLoadError message="Couldn't read the mailboxes an email can be sent from." onRetry={reread} />;
  }
  if (status === 'success' && !mailbox) return <EmailUnavailable reason={noSenderReason(mailboxes)} />;
  return (
    <LoadingWhen
      loading={status === 'pending'}
      label="Reading the mailboxes"
      className="flex flex-col gap-[var(--spacing-system-xxs)]"
    >
      {severalCanSend && mailbox ? (
        <MailboxSelect mailboxes={mailboxes} value={mailbox.id} onChange={pick} disabled={disabled} />
      ) : (
        <Input label="From" aria-label="From" labelVariant="large" value={mailbox?.address ?? ''} readOnly />
      )}
      {someOfOtherCustomer && (
        <p role="status" className="min-h-[1lh] text-ods-warning text-h6">
          {mailbox?.otherCustomer && `This mailbox is set up for another customer, ${mailbox.otherCustomer}.`}
        </p>
      )}
    </LoadingWhen>
  );
}

function noSenderReason(mailboxes: readonly CustomerEmailMailbox[]): OutboundEmailUnavailableReason {
  return mailboxes.length > 0
    ? OutboundEmailUnavailableReason.MAILBOX_CANNOT_SEND
    : OutboundEmailUnavailableReason.NO_MAILBOX;
}
