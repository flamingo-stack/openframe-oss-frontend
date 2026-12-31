'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingScope, NotFoundError, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { editMailboxViewQuery as EditMailboxViewQueryType } from '@/__generated__/editMailboxViewQuery.graphql';
import { EveryCustomerScreen } from '@/app/components/access/every-customer-screen';
import { useRetryKey } from '@/app/components/shared';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { routes } from '@/lib/routes';
import { EMAIL_SIGN_IN_PARAM } from '../../utils/send-as-presentation';
import { EMAIL_TO_TICKET_PARENTS, mailboxColumnParent } from '../shared/email-to-ticket-parents';
import { MailboxPageFrame } from '../shared/mailbox-page-frame';
import { EDIT_BLOCK_LIST_PAGE_SIZE, EDIT_MAILBOX_TITLE, EditMailboxForm } from './edit-mailbox-form';

const editMailboxViewQuery = graphql`
  query editMailboxViewQuery($id: ID!, $first: Int!) {
    mailbox(id: $id) {
      id
      setUpAt
      # The mailbox's level in the header's breadcrumbs (Settings / Email to ticket / <address> / Edit Mailbox).
      supportAddress
      defaultOrganization {
        id
      }
      ...editMailboxForm_mailbox
    }
    ...editMailboxForm_query @arguments(mailboxId: $id, first: $first)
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
  const limit = useCustomerLimit();
  const data = useLazyLoadQuery<EditMailboxViewQueryType>(
    editMailboxViewQuery,
    { id, first: EDIT_BLOCK_LIST_PAGE_SIZE },
    // The form takes its values once, when it mounts: it starts from the server, never from a cached Block list that a
    // save since has changed.
    { fetchPolicy: 'network-only', fetchKey: retryKey },
  );
  const { mailbox } = data;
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
  const mailboxLevel = mailboxColumnParent(id, mailbox.supportAddress);
  // It takes the emails of every customer: the backend refuses each change of it to a limited person.
  const coversEveryCustomer = !mailbox.defaultOrganization;
  // On its way to the setup page, or not known yet whether the person may change it: the form as it loads, not a blank
  // page. The loaded one below is another mount: the form takes its values once, when it mounts.
  if (pending || (coversEveryCustomer && limit === 'loading')) {
    return (
      <LoadingScope>
        <EditMailboxForm mailbox={null} blockList={null} mailboxLevel={mailboxLevel} />
      </LoadingScope>
    );
  }
  if (coversEveryCustomer && limit === 'limited') {
    return (
      <EveryCustomerScreen
        subject="A mailbox with no default customer"
        page={{ title: EDIT_MAILBOX_TITLE, breadcrumbs: [...EMAIL_TO_TICKET_PARENTS, mailboxLevel] }}
      />
    );
  }
  return <EditMailboxForm key={mailbox.id} mailbox={mailbox} blockList={data} mailboxLevel={mailboxLevel} />;
}
