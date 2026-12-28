'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Suspense } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { heldEmailsNoticeQuery as HeldEmailsNoticeQueryType } from '@/__generated__/heldEmailsNoticeQuery.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { ContentErrorBoundary, drawNothing, useRetryKey } from '@/app/components/shared/content-error-boundary';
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
 * the count answers or when it cannot be read, nothing at 0, nothing with the `email-to-ticket` flag off.
 */
export function HeldEmailsNotice({ className }: { className?: string }) {
  if (useFeatureFlagGate('email-to-ticket') !== 'on') return null;
  return (
    <ContentErrorBoundary label="HeldEmailsNotice" fallback={drawNothing}>
      {/* loading-standard-ok(SUSPENSE_FALLBACK): nothing until the count answers; a loading wrapper would take a gap */}
      <Suspense fallback={null}>
        <HeldEmailsNoticeQuery className={className} />
      </Suspense>
    </ContentErrorBoundary>
  );
}

function HeldEmailsNoticeQuery({ className }: { className?: string }) {
  // A discard or a release anywhere in the app marks the queue changed: the count is read again.
  const changed = useListRefreshEpoch('heldEmails');
  const retryKey = useRetryKey();
  const { heldEmailCount } = useLazyLoadQuery<HeldEmailsNoticeQueryType>(
    heldEmailsNoticeQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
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
