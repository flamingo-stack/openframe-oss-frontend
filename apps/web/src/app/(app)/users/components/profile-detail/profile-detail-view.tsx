'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  FileCheckIcon,
  FileContentIcon,
  Link01Icon,
  MonitorIcon,
  UserIcon,
  UsersGroupIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  FloatingTooltip,
  type TabItem,
  TabNavigation,
  TabSelector,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ComponentType, ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  profileDetailViewQuery as ProfileDetailViewQueryType,
  profileDetailViewQuery$data,
} from '@/__generated__/profileDetailViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import type { UserDetailTab } from '@/lib/routes';
import { deprovisionedSinceLabel, deprovisionedTag } from '../../utils/profile-presentation';
import { accountAddress } from '../../utils/user-presentation';
import {
  type ActionAccount,
  readOnlyAdornment,
  toActionAccount,
  USER_DETAIL_TITLE,
  UserTitle,
  useAccountActions,
} from '../user-detail/user-detail-header';
import { DetailsTabBody, UserDetailView } from '../user-detail/user-detail-view';
import { UserDevicesTab } from '../user-detail/user-devices-tab';
import { UserGroupsTab } from '../user-detail/user-groups-tab';
import { UserLicencesTab } from '../user-detail/user-licences-tab';
import { ProfileAccountsTab } from './profile-accounts-tab';
import { ProfileOverviewTab } from './profile-overview-tab';

/**
 * The user page with `client-identity` on (CONTRACT.md 0.12 §2 and §7): a person, read by `profile(id)`, whatever
 * directories they are in. The title and the tabs wait for it together: an id that names no profile is a directory
 * account's (a device's, a group's or a Left out row's link), and opens Tenant Management's page as it does today.
 */
const profileDetailViewQuery = graphql`
  query profileDetailViewQuery($id: ID!) {
    profile(id: $id) {
      id
      displayName
      jobTitle
      deprovisionedSince
      directoryAccounts {
        id
        source
        email
        signInName
        status
        statusReason
        readOnlyReasons
        connection {
          name
        }
        customers {
          organization {
            organizationId
          }
        }
      }
      ...profileOverviewTab_profile
      ...profileAccountsTab_profile
    }
  }
`;

type Profile = NonNullable<profileDetailViewQuery$data['profile']>;
type DirectoryAccount = Profile['directoryAccounts'][number];

export function ProfileDetailView({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading user">
      <ProfileReader id={id} />
    </LoadingSuspense>
  );
}

function ProfileReader({ id }: { id: string }) {
  if (useLoadingScope()) return <UserTitle title={USER_DETAIL_TITLE} loading />;
  return <ProfileQuery id={id} />;
}

function ProfileQuery({ id }: { id: string }) {
  const retryKey = useRetryKey();
  const { profile } = useLazyLoadQuery<ProfileDetailViewQueryType>(
    profileDetailViewQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Not a profile: a directory account's id, or nobody (Tenant Management's page then says "User not found").
  // TODO(BE, not asked yet): a way from a directory account to its person (`DirectoryAccount.profile`), so these links
  // open the person.
  if (!profile) return <UserDetailView id={id} />;
  return <ProfilePage profile={profile} />;
}

/**
 * The tabs (CONTRACT.md 0.12 §7, "Frontend, on"): Overview and the linked accounts, then the tabs Tenant Management
 * shows today, for one of the person's directory accounts at a time. A person with no directory account (a contact)
 * has the first two only.
 *
 * TODO(FE questions #3 and #10, PM and design): the phase-1 tabs of the user page and what moves, merges or goes.
 * This keeps every tab Tenant Management shows today (Details included, so its account fields are not lost) until PM
 * decides.
 */
const PROFILE_TABS: TabItem[] = [
  { id: 'overview' satisfies UserDetailTab, label: 'Overview', icon: UserIcon },
  { id: 'accounts' satisfies UserDetailTab, label: 'Accounts', icon: Link01Icon },
];

const ACCOUNT_TABS: TabItem[] = [
  { id: 'details' satisfies UserDetailTab, label: 'Details', icon: FileContentIcon, component: DetailsTabBody },
  { id: 'devices' satisfies UserDetailTab, label: 'Devices', icon: MonitorIcon, component: UserDevicesTab },
  { id: 'user-groups' satisfies UserDetailTab, label: 'Groups', icon: UsersGroupIcon, component: UserGroupsTab },
  { id: 'licences' satisfies UserDetailTab, label: 'Licences', icon: FileCheckIcon, component: UserLicencesTab },
];

const TAB_ERRORS: Partial<Record<UserDetailTab, string>> = {
  overview: "Couldn't load this user's overview.",
  accounts: "Couldn't load this user's accounts.",
  details: "Couldn't load this account's details.",
  devices: "Couldn't load this account's devices.",
  'user-groups': "Couldn't load this account's groups.",
  licences: "Couldn't load this account's licences.",
};

/** "Microsoft 365 · jane@contoso.com": one of the person's directory accounts, as the account picker names it. */
function accountLabel(account: DirectoryAccount): string {
  const address = accountAddress(account);
  const provider = providerMark(account.source).label;
  return address ? `${provider} · ${address}` : provider;
}

/**
 * Which directory account the account tabs and the title's actions are for, when the person has more than one: the
 * `?account=` of the URL, else the first.
 */
function AccountPicker({
  accounts,
  selected,
  onSelect,
}: {
  accounts: readonly DirectoryAccount[];
  selected: DirectoryAccount;
  onSelect: (id: string) => void;
}) {
  if (accounts.length < 2) return null;
  return (
    <TabSelector
      label="Directory account"
      variant="secondary"
      scrollable
      value={selected.id}
      onValueChange={onSelect}
      items={accounts.map(account => {
        const { Logo, label } = providerMark(account.source);
        return {
          id: account.id,
          label: accountLabel(account),
          icon: <Logo size={20} role="img" aria-label={label} />,
        };
      })}
      className="pt-[var(--spacing-system-l)]"
    />
  );
}

/** The Deprovisioned mark (CONTRACT.md 0.12 §2): every directory account of the person is deprovisioned or gone. */
function deprovisionedMark(profile: Profile): ReactNode {
  if (!profile.deprovisionedSince) return null;
  const tag = deprovisionedTag();
  return (
    <FloatingTooltip content={deprovisionedSinceLabel(profile.deprovisionedSince)} as="span">
      <Tag label={tag.label} variant={tag.variant} />
    </FloatingTooltip>
  );
}

/** The title, with Suspend and Edit User for the directory account the page is on (CONTRACT.md 0.12 §7). */
function ProfileTitleWithActions({ profile, account }: { profile: Profile; account: ActionAccount }) {
  const { actions, selector, confirmation } = useAccountActions(account, profile.displayName);
  return (
    <>
      <UserTitle
        title={profile.displayName}
        subtitle={profile.jobTitle ?? undefined}
        adornment={<TitleMarks marks={[deprovisionedMark(profile), readOnlyAdornment(account)]} />}
        actions={actions}
        selector={selector.length > 0 ? selector : undefined}
      />
      {confirmation}
    </>
  );
}

function TitleMarks({ marks }: { marks: readonly ReactNode[] }) {
  const shown = marks.filter(Boolean);
  if (shown.length === 0) return null;
  return <span className="flex items-center gap-[var(--spacing-system-xs)]">{shown}</span>;
}

function ProfilePage({ profile }: { profile: Profile }) {
  const { params, setParam } = useApiParams({ account: { type: 'string', default: '' } });
  const accounts = profile.directoryAccounts;
  const selected = accounts.find(account => account.id === params.account) ?? accounts[0] ?? null;
  const tabs = selected ? [...PROFILE_TABS, ...ACCOUNT_TABS] : PROFILE_TABS;

  const body = (tabId: string): ReactNode => {
    if (tabId === 'accounts') return <ProfileAccountsTab profile={profile} />;
    const accountTab = selected && ACCOUNT_TABS.find(tab => tab.id === tabId);
    if (!accountTab || !selected) return <ProfileOverviewTab profile={profile} />;
    const TabBody = accountTab.component as ComponentType<{ id: string }>;
    return (
      <>
        <AccountPicker accounts={accounts} selected={selected} onSelect={id => setParam('account', id)} />
        {/* Keyed by account: each tab reads and pages by the account it was given. */}
        <TabBody key={selected.id} id={selected.id} />
      </>
    );
  };

  return (
    <div className="flex w-full flex-col">
      {selected ? (
        <ProfileTitleWithActions profile={profile} account={toActionAccount(selected)} />
      ) : (
        // A contact: no directory account to suspend or edit. Edit on a contact is its own ticket (17tkuw6e7vy).
        <UserTitle
          title={profile.displayName}
          subtitle={profile.jobTitle ?? undefined}
          adornment={<TitleMarks marks={[deprovisionedMark(profile)]} />}
        />
      )}
      <div className="flex flex-1 flex-col">
        <TabNavigation tabs={tabs} urlSync defaultTab={PROFILE_TABS[0].id}>
          {activeTab => (
            <ContentErrorBoundary
              key={activeTab}
              label="UserTab"
              resetKey={profile.id}
              message={TAB_ERRORS[activeTab as UserDetailTab] ?? TAB_ERRORS.overview}
            >
              {body(activeTab)}
            </ContentErrorBoundary>
          )}
        </TabNavigation>
      </div>
    </div>
  );
}
