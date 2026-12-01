'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { heldEmailsNoticeQuery as HeldEmailsNoticeQueryType } from '@/__generated__/heldEmailsNoticeQuery.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { heldEmailsNotice } from '../../utils/held-email-presentation';

// Every mailbox's held emails, a disconnected one's included (contract part D, `heldEmailCount`).
const heldEmailsNoticeQuery = graphql`
  query heldEmailsNoticeQuery {
    heldEmailCount
  }
`;

/**
 * "{n} emails are waiting for review", with Review to Tickets on Hold (Figma settings 6236-119721, service desk
 * 9288-47241): over the mailbox list and the tickets board, while any email is held. An optional block: nothing until
 * the count answers, nothing at 0, nothing with the `email-to-ticket` flag off.
 */
export function HeldEmailsNotice({ className }: { className?: string }) {
  if (useFeatureFlagGate('email-to-ticket') !== 'on') return null;
  return (
    <LoadingSuspense label="Loading held emails">
      <HeldEmailsNoticeReader className={className} />
    </LoadingSuspense>
  );
}

function HeldEmailsNoticeReader({ className }: { className?: string }) {
  if (useLoadingScope()) return null;
  return <HeldEmailsNoticeQuery className={className} />;
}

function HeldEmailsNoticeQuery({ className }: { className?: string }) {
  // A discard or a release anywhere in the app marks the queue changed: the count is read again.
  const changed = useListRefreshEpoch('heldEmails');
  const { heldEmailCount } = useLazyLoadQuery<HeldEmailsNoticeQueryType>(
    heldEmailsNoticeQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: changed },
  );
  if (heldEmailCount <= 0) return null;
  const { title, description } = heldEmailsNotice(heldEmailCount);
  return (
    <div className={className}>
      <AttentionAlert
        variant="warning"
        title={title}
        description={description}
        action={
          <Button variant="outline" href={routes.settings.emailToTicket.held}>
            Review
          </Button>
        }
      />
    </div>
  );
}
