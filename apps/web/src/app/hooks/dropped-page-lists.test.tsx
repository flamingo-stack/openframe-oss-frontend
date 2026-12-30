/**
 * The app's lists, each left while its page was being read in the background and shown again after the store dropped
 * that page: each draws its page again, never its error (CU-17tkuw6h7e7, the same failure as CU-17tkuw6h6m8's Devices
 * tab). One list per area, over the real readers (`dropped-page.fixtures.tsx` says how the page is lost).
 *
 * Before the fix each threw on its root field (`Cannot destructure property 'edges' of 'data.organizations' as it is
 * undefined`) into its error boundary, with no request: react-relay handed back the lost page as it was. Now each visit
 * reads under a new key: a `ContentErrorBoundary` mounted with the list gives it a new `useRetryKey()`, which the list
 * puts into its `fetchKey`. So each list is drawn here as the app draws it, under the boundary its page puts above it,
 * and a list in a tab (or a modal) is left for the tab beside it: the page, and a boundary above the tabs, stay.
 *
 * Only a list whose variables are the same on every visit is exposed: the audit log's carry a time window anchored at
 * the visit, so each visit is a new read and none is here.
 */

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import type { ReactElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined, prefetch: () => undefined },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useParams: () => ({}),
  notFound: () => {
    throw new Error('notFound()');
  },
}));
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => 'saas-tenant' } };
});
// The auto-refresh and the hydrators wait for the subscription's answer: no guard is mounted here.
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The setup's device step lists the customers through a REST read, which never answers here: none.
vi.mock('@/app/(app)/devices/hooks/use-device-organizations', async importOriginal => ({
  ...(await importOriginal<object>()),
  useDeviceOrganizations: () => [],
}));
// The agents' marks are drawn from their server identities, provided at the app's root: a stand-in here.
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span data-agent-mark />,
}));
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('./relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

import CloudTenantsPage from '@/app/(app)/cloud-tenant-management/page';
import CustomersPage from '@/app/(app)/customers/page';
import RemoteSessionsPage from '@/app/(app)/devices/remote-sessions/page';
import { IncidentGroupTabs } from '@/app/(app)/incidents/groups/incident-group-tabs';
import { useOpenIncidentMembers } from '@/app/(app)/incidents/groups/use-open-incident-members';
import IncidentsPage from '@/app/(app)/incidents/page';
import { AssignedArticlesTab } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-tab';
import { deviceArticlesTarget } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-target';
import KnowledgeBaseFolderPage from '@/app/(app)/knowledge-base/folders/page';
import KnowledgeBasePage from '@/app/(app)/knowledge-base/page';
import { AccessChangesList } from '@/app/(app)/logs-page/access-changes/components/access-changes-list';
import { WindowsProfiles } from '@/app/(app)/monitoring/profiles/profiles-list';
import NotificationsPage from '@/app/(app)/notifications/page';
import ScriptsPage from '@/app/(app)/scripts/page';
import { EmployeeWorkTime } from '@/app/(app)/settings/components/employee-work-time';
import { MailboxDetailTabs } from '@/app/(app)/settings/email-to-ticket/components/details/mailbox-detail-tabs';
import { EmailToTicketPageShell } from '@/app/(app)/settings/email-to-ticket/components/shared/email-to-ticket-page-shell';
import EmployeesPage from '@/app/(app)/settings/employees/page';
import { DeployDeviceStep } from '@/app/(app)/setup/steps/deploy-device-step';
import { ReadyStep } from '@/app/(app)/setup/steps/ready-step';
import { AdoptDevicePicker } from '@/app/(app)/software/components/adopt/adopt-device-picker';
import { OsVersionDevicesModal } from '@/app/(app)/software/components/os-updates/overview/os-version-devices-modal';
import { OsVersionsSection } from '@/app/(app)/software/components/os-updates/overview/os-versions-section';
import { OsUpdateDevicesSection } from '@/app/(app)/software/components/os-updates/update-detail/os-update-devices';
import { SoftwarePageShell } from '@/app/(app)/software/components/shared/software-page-shell';
import { useProfileJoin } from '@/app/(app)/users/components/profile-detail/use-profile-join';
import UsersPage from '@/app/(app)/users/page';
import { noop } from '@/app/components/shared/no-next-page';
import { KnowledgeBaseItemType } from '@/generated/schema-enums';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { droppedPageHarness, messages } from './dropped-page.fixtures';
import { loadArtifacts } from './relay-artifacts.fixtures';
import { stubLayoutApis } from './use-table-layout.fixtures';

interface ListCase {
  /** The list, as the user knows it. */
  name: string;
  /** The page it is on (its URL decides its tab, its pager and its filters). */
  url: string;
  /** The operation that reads its page. */
  list: string;
  /** The list as the app draws it: under the boundary its page puts above it. */
  render: () => ReactElement;
  /** Flags the list's page reads (`tenant-management` and the rest are on). */
  flags?: Record<string, boolean>;
  /**
   * Where the user goes meanwhile, when not to another page: another tab of the same page (`url`, the page drawn
   * again), or the same component with other props (`render`, a modal closed).
   */
  away?: { url?: string; render?: () => ReactElement };
}

/** An incident's open devices, as its state line and its Resolve dialog read them. */
function OpenIncidentMembers() {
  const { members } = useOpenIncidentMembers('group-1');
  return <span>{members.length} open devices</span>;
}

/** A person's latest join, as the Summary card of their page reads it. */
function LatestJoin() {
  const join = useProfileJoin('profile-1');
  return <span>{join ? `Joined with ${join.foldedName}` : 'Never joined'}</span>;
}

const OS_VERSION = { osVersion: '10.0.19045', edition: null, deviceCount: 3, endOfSupportAt: null, supportEnded: null };

const LISTS: ListCase[] = [
  // Tabs under one page boundary: the switch keeps the page, so the boundary has to come and go with the tab.
  {
    name: 'Customers, Archived and back',
    url: '/customers',
    list: 'customersTableListQuery',
    render: () => <CustomersPage />,
    away: { url: '/customers?tab=archived' },
  },
  {
    name: 'Incidents, Snoozed and back',
    url: '/incidents',
    list: 'incidentsTableQuery',
    render: () => <IncidentsPage />,
    flags: { insights: true, [INCIDENT_GROUPS_FLAG]: false },
    away: { url: '/incidents?tab=snoozed' },
  },
  {
    name: 'Grouped incidents, Snoozed and back',
    url: '/incidents',
    list: 'incidentGroupsPagesQuery',
    render: () => <IncidentsPage />,
    flags: { insights: true, [INCIDENT_GROUPS_FLAG]: true },
    away: { url: '/incidents?tab=snoozed' },
  },
  {
    name: "An incident's devices, Timeline and back",
    url: '/incidents/details?id=group-1&tab=affected',
    list: 'incidentGroupAffectedQuery',
    render: () => (
      <ContentErrorBoundary message="Couldn't load this incident.">
        <IncidentGroupTabs groupId="group-1" onResolve={noop} />
      </ContentErrorBoundary>
    ),
    flags: { insights: true, [INCIDENT_GROUPS_FLAG]: true, 'audit-log': true },
    away: { url: '/incidents/details?id=group-1&tab=timeline' },
  },
  {
    name: 'Notifications, History and back',
    url: '/notifications',
    list: 'notificationsSectionQuery',
    render: () => <NotificationsPage />,
    away: { url: '/notifications?tab=history' },
  },
  {
    name: 'Employees, Invitations and back',
    url: '/settings/employees',
    list: 'usersListTableQuery',
    render: () => <EmployeesPage />,
    away: { url: '/settings/employees?tab=invitations' },
  },
  {
    name: 'A mailbox, Block List and back',
    url: '/settings/email-to-ticket/details?id=mailbox-1',
    list: 'heldEmailsTableQuery',
    // The tabs under the page's boundary, as its details page draws them below the mailbox's card.
    render: () => (
      <EmailToTicketPageShell title="Mailbox" errorMessage="Couldn't load this mailbox." resetKey="mailbox-1">
        {() => <MailboxDetailTabs mailboxId="mailbox-1" />}
      </EmailToTicketPageShell>
    ),
    flags: { 'email-to-ticket': true },
    away: { url: '/settings/email-to-ticket/details?id=mailbox-1&tab=block-list' },
  },
  {
    // Left out is a Status option, not a tab: it reads another list in the same table, keyed by which.
    name: 'Users, Left out and back',
    url: '/users',
    list: 'userProfilesTableQuery',
    render: () => <UsersPage />,
    flags: { 'client-identity': true },
    away: { url: '/users?status=LEFT_OUT' },
  },
  {
    name: 'A knowledge base folder, another and back',
    url: '/knowledge-base/folders?id=folder-1',
    list: 'knowledgeBaseItemsTableQuery',
    render: () => <KnowledgeBaseFolderPage />,
    away: { url: '/knowledge-base/folders?id=folder-2' },
  },
  {
    name: "An OS version's devices, closed and opened again",
    url: '/software/os',
    list: 'osVersionDevicesModalQuery',
    render: () => (
      <OsVersionDevicesModal version={OS_VERSION} organizationIds={[]} newestVersion={null} onClose={noop} />
    ),
    away: {
      render: () => <OsVersionDevicesModal version={null} organizationIds={[]} newestVersion={null} onClose={noop} />,
    },
  },

  // Lists left for another page.
  {
    name: 'Knowledge base',
    url: '/knowledge-base',
    list: 'knowledgeBaseItemsTableQuery',
    render: () => <KnowledgeBasePage />,
  },
  { name: 'Scripts', url: '/scripts', list: 'scriptsTableQuery', render: () => <ScriptsPage /> },
  { name: 'Users', url: '/users', list: 'directoryUsersTableQuery', render: () => <UsersPage /> },
  {
    name: 'Cloud tenants',
    url: '/cloud-tenant-management',
    list: 'tenantsTableQuery',
    render: () => <CloudTenantsPage />,
  },
  {
    name: 'Access changes',
    url: '/logs-page?tab=access-changes',
    list: 'accessChangesTableQuery',
    render: () => <AccessChangesList />,
  },
  {
    name: 'Monitoring profiles',
    url: '/monitoring?tab=profiles',
    list: 'profilesTableQuery',
    render: () => <WindowsProfiles />,
  },
  {
    name: 'OS versions',
    url: '/software/os',
    list: 'osVersionsSectionQuery',
    render: () => (
      <SoftwarePageShell title="OS Updates" errorMessage="Couldn't load OS updates.">
        <OsVersionsSection organizationIds={[]} revision={0} />
      </SoftwarePageShell>
    ),
  },
  {
    name: 'OS update devices',
    url: '/software/os-update?id=os-update-1',
    list: 'osUpdateDevicesTableQuery',
    render: () => <OsUpdateDevicesSection osUpdateId="os-update-1" loading={false} />,
  },
  {
    name: 'Software adoption devices',
    url: '/software/adopt?id=software-1',
    list: 'adoptDevicePickerQuery',
    render: () => <AdoptDevicePicker softwareId="software-1" selected={[]} onSelectionChange={noop} />,
  },
  {
    name: "A device's assigned articles",
    url: '/devices/details?id=machine-1',
    list: 'assignedArticlesTableQuery',
    render: () => <AssignedArticlesTab target={deviceArticlesTarget('machine-1')} />,
  },
  {
    name: 'Remote sessions',
    url: '/devices/remote-sessions',
    list: 'tenantSessionsTableQuery',
    render: () => <RemoteSessionsPage />,
    flags: { 'remote-access-approval': true, 'session-recordings': true },
  },
  {
    name: 'Open incident members',
    url: '/incidents/group?id=group-1',
    list: 'useOpenIncidentMembersQuery',
    render: () => (
      <ContentErrorBoundary message="Couldn't load the open devices.">
        <LoadingSuspense label="Loading the open devices">
          <OpenIncidentMembers />
        </LoadingSuspense>
      </ContentErrorBoundary>
    ),
  },
  {
    name: "A person's latest join",
    url: '/users/details?id=profile-1',
    list: 'useProfileJoinQuery',
    render: () => <LatestJoin />,
  },
  // The setup wizard's two steps that read the first device, each with its own boundary; a return to the wizard
  // walks to them again.
  {
    name: 'Setup, the device step',
    url: '/setup',
    list: 'firstDeviceEnrollmentRelayQuery',
    render: () => <DeployDeviceStep organizationId={null} onContinue={noop} persisting={false} />,
  },
  {
    name: 'Setup, the ready step',
    url: '/setup',
    list: 'firstDeviceEnrollmentRelayQuery',
    render: () => <ReadyStep device={null} onStart={noop} starting={false} noMingo={false} />,
  },
  {
    name: 'Work time',
    url: '/settings/employee?id=user-1',
    list: 'workTimeTableQuery',
    render: () => <EmployeeWorkTime userId="user-1" />,
  },
];

const harness = droppedPageHarness({
  answers: {
    // A folder's page lists its items only once its title says it is a folder.
    knowledgeBaseFolderTitleQuery: { knowledgeBaseItem: { type: KnowledgeBaseItemType.FOLDER, name: 'Folder' } },
  },
});

beforeAll(async () => {
  await loadArtifacts();
});

function prepare(url: string, flags?: Record<string, boolean>) {
  stubLayoutApis();
  // The REST reads beside the list (counts, filter options) never answer: the list is all a test looks at.
  vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
  useFeatureFlagsStore.getState().reset();
  useFeatureFlagsStore.getState().setFlags(
    Object.entries({ 'tenant-management': true, 'tenant-management-v2': true, 'data-table-grid': true, ...flags }).map(
      ([name, enabled]) => ({
        name,
        enabled,
      }),
    ),
  );
  window.history.replaceState(null, '', url);
  harness.setup();
}

afterEach(() => {
  harness.teardown();
  vi.unstubAllGlobals();
  useFeatureFlagsStore.getState().reset();
});

describe.each(LISTS)('$name', ({ url, list, render, flags, away }) => {
  beforeEach(() => prepare(url, flags));

  it('draws its page when shown again after the store dropped it, reading it once more', async () => {
    const visit = () => {
      window.history.replaceState(null, '', url);
      return render();
    };
    const leave = away
      ? () => {
          if (away.url) window.history.replaceState(null, '', away.url);
          return (away.render ?? render)();
        }
      : undefined;
    await harness.loseThePage(visit, list, leave);
    // Two reads of the list's page; a tab of the same list (Archived, Snoozed, History) reads its own pages too.
    const before = harness.reads(list).length;

    await harness.show(visit());
    await harness.settleUntil(() => harness.reads(list).length > before || harness.state.errors.length > 0);
    await harness.settle(50);

    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(list)).toHaveLength(before + 1);
  });
});
