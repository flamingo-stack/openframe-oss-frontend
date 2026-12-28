'use client';

import {
  FileCheckIcon,
  FileContentIcon,
  Link01Icon,
  MonitorIcon,
  TagIcon,
  UserIcon,
  UsersGroupIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ComponentType, ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { profilePage_profile$key } from '@/__generated__/profilePage_profile.graphql';
import { ViewGate } from '@/app/components/access/view-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';
import type { UserDetailTab } from '@/lib/routes';
import { toActionAccount } from '../user-detail/user-detail-header';
import { DetailsTabBody } from '../user-detail/user-detail-view';
import { UserDevicesTab } from '../user-detail/user-devices-tab';
import { UserGroupsTab } from '../user-detail/user-groups-tab';
import { UserLicencesTab } from '../user-detail/user-licences-tab';
import { AccountPicker } from './profile-account-picker';
import { ProfileAccountsTab } from './profile-accounts-tab';
import { ProfileOverviewTab } from './profile-overview-tab';
import { ProfileTicketsTab } from './profile-tickets-tab';
import { ProfileTitle } from './profile-title';

const profilePageFragment = graphql`
  fragment profilePage_profile on Profile {
    id
    directoryAccounts {
      id
      ...userDetailHeader_actionAccount
      ...profileAccountPicker_account
    }
    ...profileTitle_profile
    ...profileOverviewTab_profile
    ...profileAccountsTab_profile
    ...profileTicketsTab_profile
  }
`;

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
  { id: 'accounts' satisfies UserDetailTab, label: 'Accounts and devices', icon: Link01Icon },
];

/** The tickets this person raised (17tkuw6e7w3, prototype tab 2): last, after the account's tabs. */
const TICKETS_TAB: TabItem = { id: 'tickets' satisfies UserDetailTab, label: 'Tickets', icon: TagIcon };
const TICKETS_TAB_VIEW: Permission = 'TICKETS_VIEW';

const ACCOUNT_TABS: TabItem[] = [
  { id: 'details' satisfies UserDetailTab, label: 'Details', icon: FileContentIcon, component: DetailsTabBody },
  { id: 'devices' satisfies UserDetailTab, label: 'Devices', icon: MonitorIcon, component: UserDevicesTab },
  { id: 'user-groups' satisfies UserDetailTab, label: 'Groups', icon: UsersGroupIcon, component: UserGroupsTab },
  { id: 'licences' satisfies UserDetailTab, label: 'Licences', icon: FileCheckIcon, component: UserLicencesTab },
];

const TAB_ERRORS: Partial<Record<UserDetailTab, string>> = {
  overview: "Couldn't load this user's overview.",
  accounts: "Couldn't load this user's accounts.",
  tickets: "Couldn't load this user's tickets.",
  details: "Couldn't load this account's details.",
  devices: "Couldn't load this account's devices.",
  'user-groups': "Couldn't load this account's groups.",
  licences: "Couldn't load this account's licences.",
};

const tabError = (tabId: string) => TAB_ERRORS[tabId as UserDetailTab] ?? TAB_ERRORS.overview;

/** A person's page: the title for the directory account it is on (`?account=`, else the first), then the tabs. */
export function ProfilePage({ profile: profileKey }: { profile: profilePage_profile$key }) {
  const profile = useFragment(profilePageFragment, profileKey);
  const { params, setParam } = useApiParams({ account: { type: 'string', default: '' } });
  const accounts = profile.directoryAccounts;
  const selected = accounts.find(account => account.id === params.account) ?? accounts[0] ?? null;
  // RBAC (CU-17tkuw6b73x): the tickets need View on Tickets; the rest needs no more than the page.
  const ticketsHidden = usePermissionGate(TICKETS_TAB_VIEW) === 'denied';
  const tabs = [...PROFILE_TABS, ...(selected ? ACCOUNT_TABS : []), ...(ticketsHidden ? [] : [TICKETS_TAB])];

  const body = (tabId: string): ReactNode => {
    if (tabId === 'accounts') return <ProfileAccountsTab profile={profile} />;
    if (tabId === 'tickets') {
      return (
        <ViewGate permission={TICKETS_TAB_VIEW}>
          <ProfileTicketsTab profile={profile} />
        </ViewGate>
      );
    }
    const accountTab = selected && ACCOUNT_TABS.find(tab => tab.id === tabId);
    if (!accountTab || !selected) return <ProfileOverviewTab profile={profile} />;
    const TabBody = accountTab.component as ComponentType<{ id: string }>;
    return (
      <>
        <AccountPicker accounts={accounts} selectedId={selected.id} onSelect={id => setParam('account', id)} />
        {/* Keyed by account: each tab reads and pages by the account it was given. The boundary carries the key, so an
            account picked again is read under a new retry key, and one that fails leaves the picker in place. */}
        <ContentErrorBoundary key={selected.id} label="UserAccountTab" message={tabError(tabId)}>
          <TabBody id={selected.id} />
        </ContentErrorBoundary>
      </>
    );
  };

  return (
    <div className="flex w-full flex-col">
      <ProfileTitle profile={profile} account={selected ? toActionAccount(selected) : null} />
      <div className="flex flex-1 flex-col">
        <TabNavigation tabs={tabs} urlSync defaultTab={PROFILE_TABS[0].id}>
          {activeTab => (
            <ContentErrorBoundary key={activeTab} label="UserTab" resetKey={profile.id} message={tabError(activeTab)}>
              {body(activeTab)}
            </ContentErrorBoundary>
          )}
        </TabNavigation>
      </div>
    </div>
  );
}
