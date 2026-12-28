'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  linkedAccountsSection_profile$data,
  linkedAccountsSection_profile$key,
} from '@/__generated__/linkedAccountsSection_profile.graphql';
import type { linkedAccountsSectionConnectionsQuery as ConnectionsQueryType } from '@/__generated__/linkedAccountsSectionConnectionsQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import { linkedAccountColumns } from './linked-accounts-columns';
import { LINK_ACCOUNTS_LABEL, type LinkedAccountRow, linkedAccountRows, nothingToLink } from './linked-accounts-rows';
import { LoadFailed } from './load-failed';
import { useUnlinkAccount } from './use-unlink-account';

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

const TITLE = 'Linked Accounts';
/** A person has one account, or one per provider. */
const SKELETON_ROWS = 1;
const getRowId = (row: LinkedAccountRow) => row.id;

function LinkAccountsButton({
  onLink,
  disabled,
  requires,
}: {
  onLink: () => void;
  disabled: boolean;
  requires: ActionRequirement;
}) {
  return (
    <RequirementTooltip requires={requires}>
      <Button
        variant="outline"
        leftIcon={<Link01Icon className="text-ods-text-secondary" />}
        disabled={disabled || isUnmet(requires)}
        onClick={onLink}
      >
        {LINK_ACCOUNTS_LABEL}
      </Button>
    </RequirementTooltip>
  );
}

/** The heading and the table, from the rows it is handed (null while the person or their directories are read). */
function LinkedAccountsTable({
  profile,
  rows,
}: {
  profile: Pick<Profile, 'id' | 'displayName' | 'notAPerson'> | null;
  rows: readonly LinkedAccountRow[] | null;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('profile-linked-accounts');
  const router = useRouter();
  // Link and Unlink write the person (Manage on Cloud tenants, RBAC).
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const onLink = () => {
    if (profile) router.push(routes.users.link(profile.id));
  };
  const { requestUnlink, unlinking, confirmation } = useUnlinkAccount({
    id: profile?.id ?? '',
    name: profile?.displayName ?? '',
  });
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<LinkedAccountRow>(SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<LinkedAccountRow>({
    data: placeholderRows ?? ((rows ?? []) as LinkedAccountRow[]),
    columns: linkedAccountColumns({ onUnlink: requestUnlink, unlinking, onLink, requires: manage }),
    getRowId,
    enableSorting: false,
  });
  return (
    <>
      <CustomerTabHeader
        title={TITLE}
        // A person marked not a person is never joined.
        rightActions={
          !profile?.notAPerson && <LinkAccountsButton onLink={onLink} disabled={loading} requires={manage} />
        }
      />
      <LiveTable {...tableGrid} table={table} skeletonRows={SKELETON_ROWS} loadingCells={loading} itemName="result" />
      {confirmation}
    </>
  );
}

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
        <CustomerTabHeader title={TITLE} />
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
    <section aria-label={TITLE} className="flex flex-col gap-[var(--spacing-system-m)]">
      <ContentErrorBoundary
        resetKey={profile?.id}
        fallback={(retry, { isOffline }) => (
          <>
            <CustomerTabHeader title={TITLE} />
            <LoadFailed title="Couldn't load linked accounts." retry={retry} isOffline={isOffline} />
          </>
        )}
      >
        <LinkedAccountsLoader profile={profile} />
      </ContentErrorBoundary>
    </section>
  );
}
