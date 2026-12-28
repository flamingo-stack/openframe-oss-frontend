'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { employeeDetailsContentQuery } from '@/__generated__/employeeDetailsContentQuery.graphql';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useRetryKey } from '@/app/components/shared';
import { useRolesGate } from '@/app/hooks/use-permission-gate';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { toGlobalId } from '@/lib/relay-id';
import { EmployeeDetailsHeader } from './employee-details-header';
import { EmployeeDetailsSummary } from './employee-details-summary';

/**
 * One user — the header and the card. The work time fetches by id, so it is not
 * in here: the view mounts it beside this island rather than behind it.
 *
 * Any status resolves, a deleted user included; an unknown id resolves to null,
 * which the page reports as "not found".
 */
const employeeDetailsContentQueryNode = graphql`
  query employeeDetailsContentQuery($id: ID!) {
    node(id: $id) {
      __typename
      ... on User {
        # What the page reports to Mingo as the open view.
        ...userSummaryFields_user
        ...employeeDetailsHeader_user
        ...employeeDetailsSummary_user
      }
    }
  }
`;

/**
 * Everything on the page that waits for the record, with its own boundary. `userId` is the raw id the route carries.
 */
export function EmployeeDetailsContent({ userId }: { userId: string }) {
  return (
    <LoadingSuspense label="Loading employee">
      <EmployeeDetailsGate userId={userId} />
    </LoadingSuspense>
  );
}

/** Until it is known whether roles are drawn, the page stays in its loading form: the menu and the card differ. */
function EmployeeDetailsGate({ userId }: { userId: string }) {
  return (
    <LoadingWhen loading={useRolesGate() === 'loading'}>
      <EmployeeDetailsReader userId={userId} />
    </LoadingWhen>
  );
}

/** In a loading scope (the boundary's fallback) it reads nothing: the header and the card draw their loading form. */
function EmployeeDetailsReader({ userId }: { userId: string }) {
  const loading = useLoadingScope();
  // Mingo's context strip draws its loading form while the employee is read, instead of moving the chat when it lands.
  useTrackOpenView(null, { loading });
  if (loading) {
    return (
      <>
        <EmployeeDetailsHeader user={null} />
        <EmployeeDetailsSummary user={null} />
      </>
    );
  }
  return <EmployeeDetailsQuery userId={userId} />;
}

function EmployeeDetailsQuery({ userId }: { userId: string }) {
  const retryKey = useRetryKey();
  // An access changed here, or refused because it had changed elsewhere, is the server's to answer.
  const changed = useListRefreshEpoch('users');
  const { node } = useLazyLoadQuery<employeeDetailsContentQuery>(
    employeeDetailsContentQueryNode,
    { id: toGlobalId('User', userId) },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const user = node?.__typename === 'User' ? node : null;
  const summary = user ? toUserSummary(user) : null;

  // The Mingo "open view": the USER resolver and the `@user:id` marker take the raw id.
  useTrackOpenView(summary ? { type: OPENFRAME_RECORD_KIND.USER, id: summary.rawId, label: summary.name } : null);

  return (
    <>
      <EmployeeDetailsHeader user={user} />
      {user ? <EmployeeDetailsSummary user={user} /> : <NotFoundError message="Employee not found" />}
    </>
  );
}
