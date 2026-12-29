'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { viewOnlyLockContentQuery as ViewOnlyLockContentQueryType } from '@/__generated__/viewOnlyLockContentQuery.graphql';
import { ContentErrorBoundary, drawNothing, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { OutstandingInvoicesNotice } from './outstanding-invoices-notice';
import { WorkspaceInactiveScreen } from './workspace-inactive-screen';

const viewOnlyLockContentQuery = graphql`
  query viewOnlyLockContentQuery {
    ...outstandingInvoicesNotice_query
  }
`;

/**
 * What stands in for the paywall for someone who may read billing and not change it (Billing View without Manage): a
 * plan form they cannot submit is no way back, so the screen names who can act, as it does for a person without
 * billing. The money still owed stays readable under it: with the app locked, no other screen shows it.
 */
export function ViewOnlyLockContent() {
  return (
    <WorkspaceInactiveScreen>
      {/* Optional, like the debt screen's date: a failed read costs the invoices only. */}
      <ContentErrorBoundary label="ViewOnlyLockInvoices" fallback={drawNothing}>
        <OutstandingInvoices />
      </ContentErrorBoundary>
    </WorkspaceInactiveScreen>
  );
}

function OutstandingInvoices() {
  return (
    <LoadingSuspense label="Loading unpaid invoices">
      <OutstandingInvoicesReader />
    </LoadingSuspense>
  );
}

/** Nothing in its loading scope: a placeholder would be a box that vanishes wherever nothing is owed. */
function OutstandingInvoicesReader() {
  if (useLoadingScope()) return null;
  return <OutstandingInvoicesQuery />;
}

function OutstandingInvoicesQuery() {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<ViewOnlyLockContentQueryType>(
    viewOnlyLockContentQuery,
    {},
    // This IS the lock screen: behind the subscription gate its read would never be sent.
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );
  return (
    <div className="w-full max-w-[960px] empty:hidden">
      <OutstandingInvoicesNotice query={data} />
    </div>
  );
}
