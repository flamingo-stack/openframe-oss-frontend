'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingScope, NotFoundError, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { pendingMailboxSetupQuery as PendingMailboxSetupQueryType } from '@/__generated__/pendingMailboxSetupQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { NewMailboxFrame } from './new-mailbox-frame';
import { NewMailboxForm } from './new-mailbox-view';
import { PendingMailboxForm } from './pending-mailbox-form';

// Generate selects the same fields and links this root field to its record, so the step starts from the store.
const pendingMailboxSetupQuery = graphql`
  query pendingMailboxSetupQuery($id: ID!) {
    mailbox(id: $id) {
      id
      setUpAt
      ...pendingMailboxForm_mailbox
    }
  }
`;

/**
 * `/settings/email-to-ticket/new?id=` once Generate created the mailbox, until it is saved: its forwarding address, the routing
 * defaults and Save Mailbox. Own boundary: in its scope the reader draws the first step's locked form.
 */
export function PendingMailboxSetup({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading mailbox">
      <PendingMailboxSetupReader id={id} />
    </LoadingSuspense>
  );
}

function PendingMailboxSetupReader({ id }: { id: string }) {
  if (useLoadingScope()) return <NewMailboxForm />;
  return <PendingMailboxSetupQuery id={id} />;
}

function PendingMailboxSetupQuery({ id }: { id: string }) {
  const router = useRouter();
  const retryKey = useRetryKey();
  const [leaving, setLeaving] = useState(false);
  const { mailbox } = useLazyLoadQuery<PendingMailboxSetupQueryType>(
    pendingMailboxSetupQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Saved is `setUpAt` set (D52), whatever forwarding does.
  const saved = mailbox?.setUpAt != null;
  // A saved mailbox has no setup left: its page is the details page (a Back into history, a reload after Save).
  useEffect(() => {
    if (saved) router.replace(routes.settings.emailToTicket.details(id));
  }, [saved, id, router]);

  // On its way to the details page, or to the list once Disconnect has removed the record: the locked form, not a
  // blank page or a "not found".
  if (saved || (!mailbox && leaving)) {
    return (
      <LoadingScope>
        <NewMailboxForm />
      </LoadingScope>
    );
  }
  if (!mailbox) {
    return (
      <NewMailboxFrame>
        <NotFoundError message="Mailbox not found" onHome={() => router.replace(routes.settings.emailToTicket.list)} />
      </NewMailboxFrame>
    );
  }
  return <PendingMailboxForm key={mailbox.id} mailbox={mailbox} onLeavingChange={setLeaving} />;
}
