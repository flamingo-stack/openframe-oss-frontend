'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  linkedAccountsSection_profile$data,
  linkedAccountsSection_profile$key,
} from '@/__generated__/linkedAccountsSection_profile.graphql';
import type { linkedAccountsSectionConnectionsQuery as ConnectionsQueryType } from '@/__generated__/linkedAccountsSectionConnectionsQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import { LINKED_ACCOUNTS_TITLE, linkedAccountRows, nothingToLink } from './linked-accounts-rows';
import { LinkedAccountsTable } from './linked-accounts-table';
import { LoadFailed } from './load-failed';

const linkedAccountsSectionFragment = graphql`
  fragment linkedAccountsSection_profile on Profile {
    id
    displayName
    notAPerson
    customers {
      organizationId
      name
    }
    linkedAccounts {
      id
      system
      connection {
        id
        name
      }
      externalKey
      signInName
      matchedBy
      linkedAt
      state
    }
    directoryAccounts {
      sourceId
      status
    }
  }
`;

/**
 * The directories of the person's customers: one with no account of theirs is a "Not linked" row (the frontend derives
 * it, CONTRACT.md 0.12 §2). A customer has one directory per provider at most, so one page holds them all.
 */
const linkedAccountsSectionConnectionsQuery = graphql`
  query linkedAccountsSectionConnectionsQuery($organizationIds: [ID!]) {
    directoryConnections(filter: { organizationIds: $organizationIds }, first: 100) {
      edges {
        node {
          id
          name
          provider
          customers {
            organizationId
          }
        }
      }
    }
  }
`;

type Profile = linkedAccountsSection_profile$data;

function LinkedAccountsQuery({ profile }: { profile: Profile }) {
  const retryKey = useRetryKey();
  const organizationIds = profile.customers.map(customer => customer.organizationId);
  const data = useLazyLoadQuery<ConnectionsQueryType>(
    linkedAccountsSectionConnectionsQuery,
    { organizationIds },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Only the connections that serve one of the person's customers, whatever else the filter lets through.
  const connections = data.directoryConnections.edges
    .map(edge => edge.node)
    .filter(connection => connection.customers.some(customer => organizationIds.includes(customer.organizationId)));
  const rows = linkedAccountRows({ ...profile, connections });
  if (rows.length === 0) {
    return (
      <>
        <CustomerTabHeader title={LINKED_ACCOUNTS_TITLE} />
        <AttentionAlert variant="info" title={nothingToLink(profile.customers)} />
      </>
    );
  }
  return <LinkedAccountsTable profile={profile} rows={rows} />;
}

/** In a loading scope the table draws its loading rows; out of it, the read. */
function LinkedAccountsReader({ profile }: { profile: Profile | null }) {
  if (useLoadingScope() || !profile) return <LinkedAccountsTable profile={profile} rows={null} />;
  return <LinkedAccountsQuery profile={profile} />;
}

/** The table waits for the customers' directories (the "Not linked" rows). */
function LinkedAccountsLoader({ profile }: { profile: Profile | null }) {
  return (
    <LoadingSuspense live label="Loading linked accounts" gated={!profile}>
      <LinkedAccountsReader profile={profile} />
    </LoadingSuspense>
  );
}

/**
 * The person's directory accounts (Figma IAM, 3.2, 3.4, 3.9, 7.2; CONTRACT.md 0.12 §2): a row per linked account with
 * Unlink, a row with Link for each connected directory that has none, and Link Accounts over them. A failed read stays
 * in the section: the devices under it are on their own.
 */
export function LinkedAccountsSection({
  profile: profileKey,
}: {
  profile: linkedAccountsSection_profile$key | null | undefined;
}) {
  const profile = useFragment(linkedAccountsSectionFragment, profileKey) ?? null;
  return (
    <section aria-label={LINKED_ACCOUNTS_TITLE} className="flex flex-col gap-[var(--spacing-system-m)]">
      <ContentErrorBoundary
        resetKey={profile?.id}
        fallback={(retry, { isOffline }) => (
          <>
            <CustomerTabHeader title={LINKED_ACCOUNTS_TITLE} />
            <LoadFailed title="Couldn't load linked accounts." retry={retry} isOffline={isOffline} />
          </>
        )}
      >
        <LinkedAccountsLoader profile={profile} />
      </ContentErrorBoundary>
    </section>
  );
}
