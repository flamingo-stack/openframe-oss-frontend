'use client';

import {
  IdCardIcon,
  Link01Icon,
  TextAlignLeftIcon,
  TicketIcon,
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
import { isLiveAccount } from '../../utils/person-presentation';
import { UserGroupsTab } from '../user-detail/user-groups-tab';
import { UserLicencesTab } from '../user-detail/user-licences-tab';
import { DeprovisionedNotice } from './deprovisioned-notice';
import { tabLoadFailed, USER_LOAD_ERROR } from './load-failed';
import { AccountPicker } from './profile-account-picker';
import { ProfileAccountsTab } from './profile-accounts-tab';
import { ProfileOverviewTab } from './profile-overview-tab';
import { ProfileTicketsTab } from './profile-tickets-tab';
import { ProfileTitle } from './profile-title';

const profilePageFragment = graphql`
  fragment profilePage_profile on Profile {
    id
    deprovisionedSince
    directoryAccounts {
      id
      status
      ...profileAccountPicker_account
    }
    ...deprovisionedNotice_profile
    ...profileTitle_profile
    ...profileOverviewTab_profile
    ...profileAccountsTab_profile
    ...profileTicketsTab_profile
  }
`;

/** The person's own tabs (Figma IAM, 3.1). */
const PERSON_TABS: TabItem[] = [
  { id: 'overview' satisfies UserDetailTab, label: 'Overview', icon: TextAlignLeftIcon },
  { id: 'accounts' satisfies UserDetailTab, label: 'Accounts and Devices', icon: Link01Icon },
];

/** What a directory account holds, for one account of the person at a time; a contact has none (7.1). */
const ACCOUNT_TABS: TabItem[] = [
  { id: 'user-groups' satisfies UserDetailTab, label: 'Groups', icon: UsersGroupIcon, component: UserGroupsTab },
  { id: 'licences' satisfies UserDetailTab, label: 'Licences', icon: IdCardIcon, component: UserLicencesTab },
];

/**
 * The account's tab as Tenant Management's page has it, its heading drawn up to 16px under the tab bar, where every
 * heading of a person's page is (Figma IAM, 5.5, 5.6).
 */
function AccountTabBody({ tab, ...body }: { tab: TabItem; id: string; loading?: boolean }) {
  const TabBody = tab.component as ComponentType<{ id: string; loading?: boolean }>;
  return (
    <div className="-mt-[var(--spacing-system-mf)]">
      <TabBody {...body} />
    </div>
  );
}

const TICKETS_TAB: TabItem = { id: 'tickets' satisfies UserDetailTab, label: 'Tickets', icon: TicketIcon };
const TICKETS_TAB_VIEW: Permission = 'TICKETS_VIEW';

/** Figma IAM, 11.6. The Overview and Accounts and Devices are read with the person. */
const TAB_ERRORS: Partial<Record<UserDetailTab, string>> = {
  tickets: "Couldn't load tickets.",
  'user-groups': "Couldn't load groups.",
  licences: "Couldn't load licences.",
};

const tabFailed = (tabId: string) => tabLoadFailed(TAB_ERRORS[tabId as UserDetailTab] ?? USER_LOAD_ERROR);

/** `?account=`: the directory account Groups and Licences are for. */
const PAGE_PARAMS = { account: { type: 'string', default: '' }, tab: { type: 'string', default: '' } } as const;

/**
 * The tab a link to one that is not drawn opens: the devices of an account are among the person's (`?tab=devices`, a
 * link from before they were); anything else, Details included, is the Overview.
 */
const fallbackTab = (tab: string): UserDetailTab => (tab === 'devices' ? 'accounts' : 'overview');

/**
 * A person's page (Figma IAM, 3.1 to 3.12; a contact's, 7.1 to 7.5): the title, the notice of someone deleted from
 * their directory, then the tabs. Groups and Licences are for one directory account at a time (`?account=`, else the
 * first): a contact and a deprovisioned person have neither. Null while the person is read: every tab is drawn, as most
 * people have them all, and the title and the open tab draw their own loading form.
 */
export function ProfilePage({ profile: profileKey }: { profile: profilePage_profile$key | null }) {
  const profile = useFragment(profilePageFragment, profileKey) ?? null;
  const { params, setParam } = useApiParams(PAGE_PARAMS);
  const accounts = !profile || profile.deprovisionedSince ? [] : profile.directoryAccounts.filter(isLiveAccount);
  const selected = accounts.find(account => account.id === params.account) ?? accounts[0] ?? null;
  // RBAC (CU-17tkuw6b73x): the tickets need View on Tickets; the rest needs no more than the page.
  const ticketsHidden = usePermissionGate(TICKETS_TAB_VIEW) === 'denied';
  const tabs = [...PERSON_TABS, ...(selected || !profile ? ACCOUNT_TABS : []), ...(ticketsHidden ? [] : [TICKETS_TAB])];

  const body = (tabId: string): ReactNode => {
    if (tabId === 'accounts') return <ProfileAccountsTab profile={profile} />;
    if (tabId === 'tickets') {
      return (
        <ViewGate permission={TICKETS_TAB_VIEW}>
          <ProfileTicketsTab profile={profile} />
        </ViewGate>
      );
    }
    const accountTab = ACCOUNT_TABS.find(tab => tab.id === tabId);
    if (accountTab && !profile) return <AccountTabBody tab={accountTab} id="" loading />;
    if (!accountTab || !selected) return <ProfileOverviewTab profile={profile} />;
    return (
      <>
        <AccountPicker accounts={accounts} selectedId={selected.id} onSelect={id => setParam('account', id)} />
        {/* Keyed by account: each tab reads and pages by the account it was given. The boundary carries the key, so an
            account picked again is read under a new retry key, and one that fails leaves the picker in place. */}
        <ContentErrorBoundary key={selected.id} label="UserAccountTab" fallback={tabFailed(tabId)}>
          <AccountTabBody tab={accountTab} id={selected.id} />
        </ContentErrorBoundary>
      </>
    );
  };

  return (
    <div className="flex w-full flex-col">
      <ProfileTitle profile={profile} />
      {profile && <DeprovisionedNotice profile={profile} />}
      <div className="flex flex-1 flex-col">
        <TabNavigation tabs={tabs} staticLabels urlSync defaultTab={fallbackTab(params.tab)}>
          {activeTab => (
            <ContentErrorBoundary
              key={activeTab}
              label="UserTab"
              resetKey={profile?.id}
              fallback={tabFailed(activeTab)}
            >
              {body(activeTab)}
            </ContentErrorBoundary>
          )}
        </TabNavigation>
      </div>
    </div>
  );
}
