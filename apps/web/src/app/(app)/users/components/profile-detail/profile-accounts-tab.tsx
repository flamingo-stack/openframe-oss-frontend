'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Link01BreakIcon, Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  profileAccountsTab_profile$data,
  profileAccountsTab_profile$key,
} from '@/__generated__/profileAccountsTab_profile.graphql';
import type {
  profileAccountsTabConnectionsQuery as ConnectionsQueryType,
  profileAccountsTabConnectionsQuery$data,
} from '@/__generated__/profileAccountsTabConnectionsQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { EmptyState, useRetryKey } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { isLiveLink, linkMatchLabel, linkStateTag } from '../../utils/profile-presentation';
import { DETAIL_CARD_CLASSES, DetailCell, RowDivider } from '../user-detail/detail-card';
import { UserTabHeading } from '../user-detail/user-tab-heading';
import { ProfileDevicesBlock } from './profile-devices-block';
import { canUnlink, UNLINK_LABEL, type UnlinkTarget, useUnlinkAccount } from './use-unlink-account';

/**
 * The person's directory accounts (CONTRACT.md 0.12 §2, "User page"; F20, F21, F138): one card per linked account with
 * its sign-in name, the key OpenFrame stores, how it was matched, by whom and when; a "Not linked" card for each
 * directory of the person's customers with no live link on this profile; and the empty state of a customer with no
 * directory connected.
 *
 * Unlink on a linked account asks first and puts the account under Left out (`useUnlinkAccount`, F22, F130); it is
 * not offered on a link already unlinked, nor on a profile marked Not a person (the backend refuses it, NOT_A_CONTACT).
 * Link on a "Not linked" card opens the join wizard (Link accounts). No frame draws this tab (FE questions #2, #8,
 * #10). Under the accounts, the devices the person is the primary user of (17tkuw6e7w4): the prototype's tab 2 is
 * "Accounts and devices".
 */
const profileAccountsTabFragment = graphql`
  fragment profileAccountsTab_profile on Profile {
    id
    ...profileDevicesBlock_profile
    displayName
    notAPerson
    customers {
      organizationId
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
      evidence
      linkedAt
      state
      linkedBy {
        firstName
        lastName
        email
      }
    }
  }
`;

/**
 * The directories of the person's customers: a connection with no live link on this profile is a "Not linked" card
 * (the frontend derives it, CONTRACT.md 0.12 §2). A customer has one directory per provider at most, so one page
 * holds every connection a person's customers have.
 */
const profileAccountsTabConnectionsQuery = graphql`
  query profileAccountsTabConnectionsQuery($organizationIds: [ID!]) {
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

type LinkedAccount = profileAccountsTab_profile$data['linkedAccounts'][number];

/** "sync" when the directory sync linked the account (CONTRACT.md 0.12 §2), the technician's name otherwise. */
function linkedByLabel(linkedBy: LinkedAccount['linkedBy']): string {
  if (!linkedBy) return 'Sync';
  return [linkedBy.firstName, linkedBy.lastName].filter(Boolean).join(' ') || linkedBy.email;
}

function DirectoryTitle({ provider, name }: { provider: string; name: string | null | undefined }) {
  const { Logo, label } = providerMark(provider);
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <Logo size={24} role="img" aria-label={label} />
      <span className="truncate">{name ? `${label} · ${name}` : label}</span>
    </span>
  );
}

function AccountCard({
  title,
  tag,
  action,
  children,
}: {
  title: React.ReactNode;
  tag: React.ReactNode;
  /** A button after the tag, beside the heading (Unlink). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <div className="flex min-w-0 items-center justify-between gap-[var(--spacing-system-s)]">
        <h3 className="flex min-w-0 flex-1 items-center justify-between gap-[var(--spacing-system-s)] text-ods-text-secondary text-h5">
          {title}
          {tag}
        </h3>
        {action}
      </div>
      <div className={DETAIL_CARD_CLASSES}>{children}</div>
    </section>
  );
}

function LinkedAccountCard({
  account,
  onUnlink,
  unlinking,
  requires,
}: {
  account: LinkedAccount;
  /** Absent where Unlink is not offered (`canUnlink`). */
  onUnlink?: (target: UnlinkTarget) => void;
  unlinking: boolean;
  /** What Unlink needs (Manage on Cloud tenants, RBAC): unmet, it is drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  const state = linkStateTag(account.state);
  const linkedAt = parseInstant(account.linkedAt);
  return (
    <AccountCard
      title={<DirectoryTitle provider={account.system} name={account.connection?.name} />}
      tag={<Tag label={state.label} variant={state.variant} />}
      action={
        onUnlink && (
          <RequirementTooltip requires={requires}>
            <Button
              variant="outline"
              size="small"
              leftIcon={<Link01BreakIcon className="text-ods-text-secondary" />}
              disabled={unlinking || isUnmet(requires)}
              onClick={() =>
                onUnlink({
                  linkedAccountId: account.id,
                  system: account.system,
                  signInName: account.signInName ?? null,
                })
              }
            >
              {UNLINK_LABEL}
            </Button>
          </RequirementTooltip>
        )
      }
    >
      <DetailCell>
        <InfoCell label="Sign-in name" value={account.signInName ?? null} />
      </DetailCell>
      <DetailCell>
        <InfoCell label="Stored key" value={account.externalKey} />
      </DetailCell>
      <RowDivider at="narrow" />
      <DetailCell>
        <InfoCell label="Matched" value={linkMatchLabel(account.matchedBy, account.evidence)} />
      </DetailCell>
      <DetailCell>
        <InfoCell label="Linked by" value={linkedByLabel(account.linkedBy)} />
      </DetailCell>
      <RowDivider at="all" />
      <DetailCell className="col-span-2 content-lg:col-span-4">
        <InfoCell label="Linked on" value={linkedAt ? formatDate(linkedAt) : null} />
      </DetailCell>
    </AccountCard>
  );
}

/**
 * A directory of the person's customers where no account is linked to this person. Link opens the join wizard
 * (FL5, D15): phase 1 has no mutation that links an account, so the account comes with the profile it is on.
 */
function NotLinkedCard({
  provider,
  name,
  onLink,
  requires,
}: {
  provider: string;
  name: string;
  /** Null for a profile marked Not a person, which is never joined. */
  onLink: (() => void) | null;
  /** What Link needs (Manage on Cloud tenants, RBAC): unmet, it is drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  return (
    <AccountCard
      title={<DirectoryTitle provider={provider} name={name} />}
      tag={<Tag label="Not linked" variant="grey" />}
    >
      <DetailCell className="col-span-2 content-lg:col-span-3">
        <InfoCell label="Account" value="No account in this directory is linked to this person." />
      </DetailCell>
      {onLink && (
        <DetailCell className="col-span-2 justify-end content-lg:col-span-1">
          <RequirementTooltip requires={requires}>
            <Button
              variant="outline"
              onClick={onLink}
              disabled={isUnmet(requires)}
              aria-label={`Link an account of ${name}`}
            >
              Link
            </Button>
          </RequirementTooltip>
        </DetailCell>
      )}
    </AccountCard>
  );
}

export function ProfileAccountsTab({ profile: profileKey }: { profile: profileAccountsTab_profile$key }) {
  const profile = useFragment(profileAccountsTabFragment, profileKey);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <UserTabHeading title="Accounts and devices" />
      {/* First: the accounts' empty state (no directory connected) fills the page down to its end. */}
      <ProfileDevicesBlock profile={profile} />
      <AccountsLoading profile={profile} />
    </div>
  );
}

/** The accounts list waits for the customer's connections (the "Not linked" rows); the heading does not. */
function AccountsLoading({ profile }: { profile: profileAccountsTab_profile$data }) {
  return (
    <LoadingSuspense live label="Loading accounts">
      <AccountsReader profile={profile} />
    </LoadingSuspense>
  );
}

function AccountsReader({ profile }: { profile: profileAccountsTab_profile$data }) {
  if (useLoadingScope()) return <AccountCards profile={profile} connections={null} />;
  return <AccountsQuery profile={profile} />;
}

function AccountsQuery({ profile }: { profile: profileAccountsTab_profile$data }) {
  const retryKey = useRetryKey();
  const organizationIds = profile.customers.map(customer => customer.organizationId);
  const data = useLazyLoadQuery<ConnectionsQueryType>(
    profileAccountsTabConnectionsQuery,
    { organizationIds },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Only the connections that serve one of the person's customers, whatever else the filter lets through.
  const connections = data.directoryConnections.edges
    .map(edge => edge.node)
    .filter(connection => connection.customers.some(customer => organizationIds.includes(customer.organizationId)));
  return <AccountCards profile={profile} connections={connections} />;
}

type Connection = profileAccountsTabConnectionsQuery$data['directoryConnections']['edges'][number]['node'];

function AccountCards({
  profile,
  connections,
}: {
  profile: profileAccountsTab_profile$data;
  /** Null while the customers' directories are read. */
  connections: readonly Connection[] | null;
}) {
  const linkedConnections = new Set(
    profile.linkedAccounts
      .filter(account => isLiveLink(account.state) && account.connection)
      .map(account => account.connection?.id),
  );
  const notLinked = (connections ?? []).filter(connection => !linkedConnections.has(connection.id));
  const router = useRouter();
  const onLink = profile.notAPerson ? null : () => router.push(routes.users.link(profile.id));
  const { requestUnlink, unlinking, confirmation } = useUnlinkAccount({ id: profile.id, name: profile.displayName });
  // Unlink and Link (the join wizard) write the person (Manage on Cloud tenants, RBAC).
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');

  // F138: the person's customers have no directory connected, and nothing is linked.
  if (connections && connections.length === 0 && profile.linkedAccounts.length === 0) {
    return (
      <EmptyState icon={<Link01Icon />} title="No directory connected" description="There is nothing to link here." />
    );
  }
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {profile.linkedAccounts.map(account => (
        <LinkedAccountCard
          key={account.id}
          account={account}
          onUnlink={canUnlink(profile.notAPerson, account.state) ? requestUnlink : undefined}
          unlinking={unlinking}
          requires={manage}
        />
      ))}
      {notLinked.map(connection => (
        <NotLinkedCard
          key={connection.id}
          provider={connection.provider}
          name={connection.name}
          onLink={onLink}
          requires={manage}
        />
      ))}
      {confirmation}
    </div>
  );
}
