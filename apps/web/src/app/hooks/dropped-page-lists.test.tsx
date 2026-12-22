/**
 * The app's lists, each left while its page was being read in the background and shown again after the store dropped
 * that page: each draws its page again, never its error (CU-17tkuw6h7e7, the same failure as CU-17tkuw6h6m8's Devices
 * tab). One list per area, over the real readers (`dropped-page.fixtures.tsx` says how the page is lost).
 *
 * Before the fix each threw on its root field (`Cannot destructure property 'edges' of 'data.organizations' as it is
 * undefined`) into its error boundary, with no request: react-relay handed back the lost page as it was.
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
}));
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => 'saas-tenant' } };
});
// The auto-refresh and the hydrators wait for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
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

import { TenantListView } from '@/app/(app)/cloud-tenant-management/components/tenant-list/tenant-list-view';
import { CustomersTable } from '@/app/(app)/customers/components/customers-table';
import RemoteSessionsPage from '@/app/(app)/devices/remote-sessions/page';
import { IncidentsTable } from '@/app/(app)/incidents/components/incidents-table';
import { useOpenIncidentMembers } from '@/app/(app)/incidents/groups/use-open-incident-members';
import { KnowledgeBaseView } from '@/app/(app)/knowledge-base/components/item-list/knowledge-base-view';
import { AccessChangesList } from '@/app/(app)/logs-page/access-changes/components/access-changes-list';
import { WindowsProfiles } from '@/app/(app)/monitoring/profiles/profiles-list';
import { NotificationsPageView } from '@/app/(app)/notifications/components/notifications-page-view';
import ScriptsPage from '@/app/(app)/scripts/page';
import { ScriptsTable } from '@/app/(app)/scripts/script/components/scripts-table';
import { EmployeeWorkTime } from '@/app/(app)/settings/components/employee-work-time';
import { NewOwnerCandidates } from '@/app/(app)/settings/components/new-owner/new-owner-candidates';
import { CompanyAndUsersTab } from '@/app/(app)/settings/components/tabs/company-and-users';
import { OsUpdateDevicesSection } from '@/app/(app)/software/components/os-updates/update-detail/os-update-devices';
import { UsersView } from '@/app/(app)/users/components/users-list/users-view';
import { droppedPageHarness, messages } from './dropped-page.fixtures';
import { loadArtifacts } from './relay-artifacts.fixtures';
import { stubLayoutApis } from './use-table-layout.fixtures';

interface ListCase {
  /** The list, as the user knows it. */
  name: string;
  /** The page it is on (its URL decides its pager and its filters). */
  url: string;
  /** The operation that reads its page. */
  list: string;
  render: () => ReactElement;
  /** Flags the list's page reads (`tenant-management` and the rest are on). */
  flags?: Record<string, boolean>;
}

/** An incident's open devices, as its state line and its Resolve dialog read them. */
function OpenIncidentMembers() {
  const { members } = useOpenIncidentMembers('group-1');
  return <span>{members.length} open devices</span>;
}

const LISTS: ListCase[] = [
  { name: 'Customers', url: '/customers', list: 'customersTableListQuery', render: () => <CustomersTable /> },
  { name: 'Incidents', url: '/incidents', list: 'incidentsTableQuery', render: () => <IncidentsTable tab="current" /> },
  {
    name: 'Access changes',
    url: '/logs-page?tab=access-changes',
    list: 'accessChangesTableQuery',
    render: () => <AccessChangesList />,
  },
  {
    name: 'Notifications',
    url: '/notifications',
    list: 'notificationsSectionQuery',
    render: () => <NotificationsPageView />,
  },
  { name: 'Scripts', url: '/scripts', list: 'scriptsTableQuery', render: () => <ScriptsTable /> },
  {
    name: 'Knowledge base',
    url: '/knowledge-base',
    list: 'knowledgeBaseItemsTableQuery',
    render: () => <KnowledgeBaseView folderId={null} />,
  },
  { name: 'Users', url: '/users', list: 'directoryUsersTableQuery', render: () => <UsersView /> },
  {
    name: 'Employees',
    url: '/settings?tab=company-and-users',
    list: 'usersListTableQuery',
    render: () => <CompanyAndUsersTab />,
  },
  {
    name: 'Monitoring profiles',
    url: '/monitoring?tab=profiles',
    list: 'profilesTableQuery',
    render: () => <WindowsProfiles />,
  },
  {
    name: 'OS update devices',
    url: '/software/os-update?id=os-update-1',
    list: 'osUpdateDevicesTableQuery',
    render: () => <OsUpdateDevicesSection osUpdateId="os-update-1" loading={false} />,
  },
  {
    name: 'Cloud tenants',
    url: '/cloud-tenant-management',
    list: 'tenantsTableQuery',
    render: () => <TenantListView />,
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
    name: 'Work time',
    url: '/settings/employee?id=user-1',
    list: 'workTimeTableQuery',
    render: () => <EmployeeWorkTime userId="user-1" />,
  },
];

const harness = droppedPageHarness();

beforeAll(async () => {
  await loadArtifacts();
});

function prepare(url: string, flags?: Record<string, boolean>) {
  stubLayoutApis();
  // The REST reads beside the list (counts, filter options) never answer: the list is all a test looks at.
  vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
  useFeatureFlagsStore.getState().reset();
  useFeatureFlagsStore.getState().setFlags(
    Object.entries({ 'tenant-management': true, 'data-table-grid': true, ...flags }).map(([name, enabled]) => ({
      name,
      enabled,
    })),
  );
  window.history.replaceState(null, '', url);
  harness.setup();
}

afterEach(() => {
  harness.teardown();
  vi.unstubAllGlobals();
  useFeatureFlagsStore.getState().reset();
});

describe.each(LISTS)('$name', ({ url, list, render, flags }) => {
  beforeEach(() => prepare(url, flags));

  it('draws its page when shown again after the store dropped it, reading it once more', async () => {
    await harness.loseThePage(render, list);
    expect(harness.reads(list)).toHaveLength(2);

    await harness.show(render());
    await harness.settleUntil(() => harness.reads(list).length >= 3 || harness.state.errors.length > 0);
    await harness.settle(50);

    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(list)).toHaveLength(3);
  });
});

describe('A page still missing after it was read again', () => {
  beforeEach(() => prepare('/scripts'));

  it("shows the list's error, with its Retry, and asks once", async () => {
    await harness.loseThePage(() => <ScriptsPage />, 'scriptsTableQuery');
    harness.answerWithout('scriptsTableQuery', ['scripts']);

    await harness.show(<ScriptsPage />);
    await harness.settleUntil(() => harness.text().includes("Couldn't load scripts."));

    expect(harness.text()).toContain("Couldn't load scripts.");
    expect(messages(harness.state.errors)).toEqual(['Relay: scriptsTableQuery has no scripts after it was read again']);
    expect(harness.reads('scriptsTableQuery')).toHaveLength(3);
  });
});

describe('The New Owner list', () => {
  beforeEach(() => prepare('/settings'));

  it('still reads past a locked workspace: its read keeps the subscription-gate bypass', async () => {
    await harness.show(
      <NewOwnerCandidates
        currentUserId="user-1"
        organizationName="Acme"
        search=""
        isSearching={false}
        onSearch={() => undefined}
        value=""
        picked={null}
        onChange={() => undefined}
        disabled={false}
      />,
    );
    await harness.settleUntil(() => harness.reads('newOwnerCandidatesQuery').length > 0);

    expect(harness.reads('newOwnerCandidatesQuery').map(read => read.cacheConfig.metadata)).toEqual([
      { skipSubscriptionGate: true },
    ]);
  });
});
