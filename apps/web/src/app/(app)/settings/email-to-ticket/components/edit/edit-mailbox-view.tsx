'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { NotFoundError, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { editMailboxViewQuery as EditMailboxViewQueryType } from '@/__generated__/editMailboxViewQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { EMAIL_SIGN_IN_PARAM } from '../../utils/send-as-presentation';
import { mailboxColumnParent } from '../shared/email-to-ticket-parents';
import { MailboxPageFrame } from '../shared/mailbox-page-frame';
import { EDIT_MAILBOX_TITLE, EditMailboxForm } from './edit-mailbox-form';

const editMailboxViewQuery = graphql`
  query editMailboxViewQuery($id: ID!) {
    mailbox(id: $id) {
      id
      setUpAt
      # The mailbox's level in the header's breadcrumbs (Settings / Email to ticket / <address> / Edit Mailbox).
      supportAddress
      ...editMailboxForm_mailbox
    }
    emailBlockList(mailboxId: $id, first: 100) {
      ...editMailboxForm_blockList
    }
  }
`;

/**
 * `/settings/email-to-ticket/edit?id=` (Figma 4679-130269): the send-only sign-in, the routing defaults of new tickets
 * and the Block list.
 */
export function EditMailboxView({ id, loading = false }: { id: string; loading?: boolean }) {
  return (
    <LoadingSuspense live label="Loading mailbox" gated={loading}>
      <EditMailboxReader id={id} />
    </LoadingSuspense>
  );
}

function EditMailboxReader({ id }: { id: string }) {
  if (useLoadingScope()) {
    // The mailbox's level in the header is a bar while it is read.
    return <EditMailboxForm mailbox={null} blockList={null} mailboxLevel={mailboxColumnParent(id)} />;
  }
  return <EditMailboxQuery id={id} />;
}

function EditMailboxQuery({ id }: { id: string }) {
  const router = useRouter();
  const emailSignIn = useSearchParams().get(EMAIL_SIGN_IN_PARAM);
  const retryKey = useRetryKey();
  const { mailbox, emailBlockList } = useLazyLoadQuery<EditMailboxViewQueryType>(
    editMailboxViewQuery,
    { id },
    // The form takes its values once, when it mounts: it starts from the server, never from a cached Block list that a
    // save since has changed.
    { fetchPolicy: 'network-only', fetchKey: retryKey },
  );
  // Not saved yet (D52: `setUpAt` is null): its settings are the setup page's. The send-only sign-in returns here
  // (the server builds the return), so its answer goes on with the mailbox to the setup page.
  const pending = mailbox != null && mailbox.setUpAt == null;
  useEffect(() => {
    if (pending) router.replace(routes.settings.emailToTicket.new({ id, emailSignIn }));
  }, [pending, id, emailSignIn, router]);

  if (!mailbox) {
    return (
      <MailboxPageFrame title={EDIT_MAILBOX_TITLE}>
        <NotFoundError message="Mailbox not found" onHome={() => router.replace(routes.settings.emailToTicket.list)} />
      </MailboxPageFrame>
    );
  }
  // On its way to the setup page: the form locked, not a blank page.
  return (
    <EditMailboxForm
      key={mailbox.id}
      mailbox={pending ? null : mailbox}
      blockList={emailBlockList}
      mailboxLevel={mailboxColumnParent(id, mailbox.supportAddress)}
    />
  );
}
