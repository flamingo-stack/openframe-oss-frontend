'use client';

import { Input, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type CustomerEmailMailbox,
  fetchCustomerEmailOptions,
} from '@/app/(app)/incidents/customer-email/customer-email-api';
import { unavailableCopy } from '@/app/(app)/incidents/customer-email/customer-email-errors';
import { MailboxSelect } from '@/app/(app)/incidents/customer-email/mailbox-select';
import { incidentQueryKeys } from '@/app/(app)/incidents/utils/query-keys';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { OutboundEmailUnavailableReason } from '@/generated/schema-enums';

/**
 * The mailbox Send to Client emails from: the one picked while it can still send, else the server's suggestion. Only
 * the mailboxes decide whether an email can go: the read's own `available` also says no for a customer without
 * contacts, and here any address is allowed. A read that failed offers no mailbox. Read once per opening.
 */
export function useSenderMailbox(organizationId: string) {
  const [pickedId, pick] = useState<string | null>(null);
  const { data, status, isFetching, refetch } = useQuery({
    queryKey: incidentQueryKeys.customerEmailOptions(organizationId),
    queryFn: () => fetchCustomerEmailOptions(organizationId),
    retry: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
  const mailboxes = status === 'success' ? data.mailboxes : [];
  const sendable = mailboxes.filter(entry => entry.canSend);
  const mailbox = sendable.find(entry => entry.id === pickedId) ?? sendable.find(entry => entry.suggested);
  return {
    status,
    mailboxes,
    mailbox,
    severalCanSend: sendable.length > 1,
    pick,
    reading: isFetching,
    reread: () => void refetch(),
  };
}

interface SendToClientFromProps {
  sender: ReturnType<typeof useSenderMailbox>;
  disabled: boolean;
}

/** From, or in its place why no email can go. A choice only when several mailboxes can send. */
export function SendToClientFrom({ sender, disabled }: SendToClientFromProps) {
  const { status, mailboxes, mailbox, severalCanSend, pick, reread } = sender;
  if (status === 'error') {
    return <SectionLoadError message="Couldn't read the mailboxes an email can be sent from." onRetry={reread} />;
  }
  if (status === 'success' && !mailbox) {
    return (
      <p role="status" className="text-ods-text-primary text-h4">
        {unavailableCopy(noSenderReason(mailboxes))}
      </p>
    );
  }
  return (
    <LoadingWhen loading={status === 'pending'} label="Reading the mailboxes">
      {severalCanSend && mailbox ? (
        <MailboxSelect mailboxes={mailboxes} value={mailbox.id} onChange={pick} disabled={disabled} />
      ) : (
        <Input label="From" aria-label="From" labelVariant="large" value={mailbox?.address ?? ''} readOnly />
      )}
    </LoadingWhen>
  );
}

function noSenderReason(mailboxes: readonly CustomerEmailMailbox[]): OutboundEmailUnavailableReason {
  return mailboxes.length > 0
    ? OutboundEmailUnavailableReason.MAILBOX_CANNOT_SEND
    : OutboundEmailUnavailableReason.NO_MAILBOX;
}
