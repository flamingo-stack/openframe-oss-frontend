/**
 * The machine's own accounts are always the Local Accounts tab, under that name. Users is the directory's users and is
 * shown only where the tenant has a directory, with Directory beside it. While the flags are read a SaaS tenant (phase 2
 * is on there) keeps the directory tabs in their loading form, as it does while only the synced-connection count is out;
 * a self-hosted one draws Local Accounts and no directory tabs. A tab over another area's data (RBAC, CU-17tkuw6b73x) is
 * there only for a person with that area's View.
 */

import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import type { Permission } from '@/lib/access';
import { BETA_BADGE } from '@/lib/beta-badge';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const flags = vi.hoisted(() => ({
  phase2: 'on' as FeatureFlagGate,
  tableGrid: 'off' as FeatureFlagGate,
  auditLog: 'off' as FeatureFlagGate,
}));
// The real permission gates (RBAC, CU-17tkuw6b73x) over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// The app's one table flag (`data-table-grid`), as the real hook answers it: its gate, and the layout for a gate.
vi.mock('@/app/hooks/use-table-layout', () => ({
  useTableGridGate: () => flags.tableGrid,
  tableLayoutFor: (gate: FeatureFlagGate) => (gate === 'on' ? 'grid' : 'cards'),
}));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useTenantManagementV2Gate: () => flags.phase2,
}));
vi.mock('../../hooks/use-session-recordings-gate', () => ({ useSessionRecordingsGate: () => 'on' }));
vi.mock('@/app/(app)/incidents/hooks/use-incidents-gate', () => ({ useIncidentsGate: () => 'on' }));
vi.mock('@/app/hooks/use-audit-log-gate', () => ({ useAuditLogGate: () => flags.auditLog }));

// The tabs are stand-ins: what is under test is which one each gate value picks, and the real ones need Relay. A tab
// with a table also shows the layout it was handed and whether it sits in a loading scope (`data-table`).
vi.mock('./users-tab', async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return {
    UsersTab: ({ tableLayout }: { tableLayout?: string }) => {
      const loading = useLoadingScope();
      return (
        <div data-table={`${tableLayout}${loading ? ', loading' : ''}`}>
          {loading ? 'local accounts, loading' : 'local accounts'}
        </div>
      );
    },
  };
});
vi.mock('./directory-users-tab', async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return {
    DirectoryUsersTab: ({ tableLayout }: { tableLayout?: string }) => {
      const loading = useLoadingScope();
      return (
        <div data-table={`${tableLayout}${loading ? ', loading' : ''}`}>
          {loading ? 'directory users, loading' : 'directory users'}
        </div>
      );
    },
  };
});
const tableTab = vi.hoisted(() => async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return function TableTab({ tableLayout }: { tableLayout?: string }) {
    return <div data-table={`${tableLayout}${useLoadingScope() ? ', loading' : ''}`} />;
  };
});
vi.mock('./directory-tab', async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return { DirectoryTab: () => <div>{useLoadingScope() ? 'directory records, loading' : 'directory records'}</div> };
});
vi.mock('./activity-tab', async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return { ActivityTab: () => <div>{useLoadingScope() ? 'activity, loading' : 'activity'}</div> };
});
vi.mock('./agents-tab', () => ({ AgentsTab: () => null }));
vi.mock('./device-logs/device-logs-tab', () => ({ DeviceLogsTab: () => null }));
vi.mock('./hardware-tab', () => ({ HardwareTab: () => null }));
vi.mock('./incidents-tab', () => ({ IncidentsTab: () => null }));
vi.mock('./mdm-profiles-tab', () => ({ MdmProfilesTab: () => null }));
vi.mock('./network-tab', () => ({ NetworkTab: () => null }));
vi.mock('./os-tab', () => ({ OsTab: () => null }));
vi.mock('./overview-tab', () => ({ OverviewTab: () => null }));
vi.mock('./policies-tab', () => ({ PoliciesTab: () => null }));
vi.mock('./remote-sessions-tab', async () => ({ RemoteSessionsTab: await tableTab() }));
vi.mock('./security-tab', () => ({ SecurityTab: () => null }));
vi.mock('./software-tab', async () => ({ SoftwareTab: await tableTab() }));
vi.mock('./tickets-tab', async () => ({ TicketsTab: await tableTab() }));
vi.mock('./vulnerabilities-tab', async () => ({ VulnerabilitiesTab: await tableTab() }));
vi.mock('@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-tab', () => ({
  AssignedArticlesTab: () => null,
}));
vi.mock('@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-target', () => ({
  deviceArticlesTarget: () => null,
}));

import { deviceTabView } from './device-tab-view';
import { ALL_DEVICE_TABS, DeviceDirectoryGateContext, resolveDeviceTab, useDeviceTabs } from './device-tabs';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
});
afterEach(() => useFeatureFlagsStore.getState().reset());

function renderTab(id: string, gate: FeatureFlagGate) {
  const Tab = ALL_DEVICE_TABS.find(tab => tab.id === id)?.component as ComponentType<{ device: null }>;
  act(() => {
    root.render(
      <DeviceDirectoryGateContext.Provider value={gate}>
        <Tab device={null} />
      </DeviceDirectoryGateContext.Provider>,
    );
  });
  return container.textContent;
}

function TabList({ gate, requested }: { gate: FeatureFlagGate; requested?: string }) {
  return <div>{useDeviceTabs(gate, { requested }).map(tab => `${tab.id} `)}</div>;
}

/** The tabs the page offers; `requested` is the URL's tab, when a link asks for one. */
function tabIds(gate: FeatureFlagGate, requested?: string) {
  act(() => {
    root.render(<TabList gate={gate} requested={requested} />);
  });
  return container.textContent?.split(' ');
}

const appMode = (mode: 'saas-tenant' | 'oss-tenant') => {
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: mode };
};
afterEach(() => {
  window.__ENV = { NODE_ENV: 'test' };
});

describe('device tabs and the directory gate', () => {
  beforeEach(() => {
    flags.phase2 = 'on';
    flags.tableGrid = 'off';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows Local Accounts and no Users or Directory where the tenant has no directory', () => {
    expect(renderTab('local-accounts', 'off')).toBe('local accounts');
    expect(tabIds('off')).toContain('local-accounts');
    expect(tabIds('off')).not.toContain('users');
    expect(tabIds('off')).not.toContain('directory');
  });

  it('labels the local accounts tab Local Accounts', () => {
    expect(ALL_DEVICE_TABS.find(tab => tab.id === 'local-accounts')?.label).toBe('Local Accounts');
  });

  it('puts MDM after Security in the device navigation', () => {
    const ids = ALL_DEVICE_TABS.map(tab => tab.id);
    expect(ids.indexOf('mdm')).toBe(ids.indexOf('security') + 1);
  });

  it('stamps Incidents, MDM and Device Logs Beta, and no other tab', () => {
    expect(ALL_DEVICE_TABS.filter(tab => tab.badge === BETA_BADGE).map(tab => tab.id)).toEqual([
      'incidents',
      'mdm',
      'device-logs',
    ]);
  });

  it('shows directory users, the local accounts beside them and the Directory tab where it has one', () => {
    expect(renderTab('users', 'on')).toBe('directory users');
    expect(renderTab('local-accounts', 'on')).toBe('local accounts');
    expect(tabIds('on')).toEqual(expect.arrayContaining(['users', 'local-accounts', 'directory']));
    expect(tabIds('on')?.indexOf('local-accounts')).toBe((tabIds('on')?.indexOf('users') ?? -2) + 1);
  });

  it('keeps the directory tabs in place, loading, on SaaS while the flags are read', () => {
    appMode('saas-tenant');
    flags.phase2 = 'loading';
    expect(tabIds('loading')).toEqual(expect.arrayContaining(['users', 'directory', 'local-accounts']));
    expect(renderTab('users', 'loading')).toBe('directory users, loading');
  });

  it('draws Local Accounts, and no directory tabs, on a self-hosted tenant while the flags are read', () => {
    appMode('oss-tenant');
    flags.phase2 = 'loading';
    expect(tabIds('loading')).toContain('local-accounts');
    expect(tabIds('loading')).not.toContain('users');
    expect(tabIds('loading')).not.toContain('directory');
  });

  it('keeps the directory tabs in place, loading, while phase 2 is on and the connection count is out', () => {
    expect(tabIds('loading')).toEqual(expect.arrayContaining(['users', 'directory', 'local-accounts']));
    expect(renderTab('users', 'loading')).toBe('directory users, loading');
    expect(renderTab('directory', 'loading')).toBe('directory records, loading');
    expect(renderTab('local-accounts', 'loading')).toBe('local accounts');
  });

  it("is main's page where phase 2 is off", () => {
    flags.phase2 = 'off';
    expect(tabIds('off')).toContain('local-accounts');
    expect(tabIds('off')).not.toContain('users');
    expect(tabIds('off')).not.toContain('directory');
  });
});

/**
 * Activity, the device's audit log, is the audit log's (`useAuditLogGate`: a saas tenant, its flag and the grid): only
 * where that gate says on, the last tab, stamped New. While the gate is read only a link to the tab keeps it, loading.
 */
describe('device tabs and the audit log gate', () => {
  beforeEach(() => {
    flags.phase2 = 'on';
    flags.auditLog = 'off';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows Activity, last, where the audit log is on', () => {
    flags.auditLog = 'on';
    const ids = tabIds('off')?.filter(Boolean);
    expect(ids?.at(-1)).toBe('activity');
    expect(ids?.at(-2)).toBe('assigned-articles');
  });

  it('leaves Activity out where the audit log is off, and while its gate is read', () => {
    flags.auditLog = 'off';
    expect(tabIds('off')).not.toContain('activity');
    flags.auditLog = 'loading';
    expect(tabIds('off')).not.toContain('activity');
  });

  it('names the tab Activity, stamped New', () => {
    const activity = ALL_DEVICE_TABS.find(tab => tab.id === 'activity');
    expect(activity?.label).toBe('Activity');
    expect(activity?.badge).toBe('New');
  });

  it('opens a link to Activity in its loading form while the gate is read, and Overview where it says off', () => {
    const opened = () => resolveDeviceTab('activity', tabIds('off', 'activity') ?? [], 'overview');
    flags.auditLog = 'loading';
    expect(opened()).toBe('activity');
    expect(renderTab('activity', 'off')).toBe('activity, loading');
    flags.auditLog = 'on';
    expect(opened()).toBe('activity');
    expect(renderTab('activity', 'off')).toBe('activity');
    flags.auditLog = 'off';
    expect(opened()).toBe('overview');
  });
});

/**
 * The tabs with a table take the app's one table flag (`data-table-grid`): the grid table when it is on, card rows when
 * it is off, and a loading form while it is read, so that a table never draws one layout and swaps to the other.
 */
describe('device tabs and the table flag', () => {
  /** Every tab whose table moves with the flag; `users` is the directory users where the tenant has a directory. */
  const TABLE_TABS = ['users', 'local-accounts', 'software', 'vulnerabilities', 'tickets', 'remote-sessions'] as const;

  beforeEach(() => {
    flags.phase2 = 'on';
    flags.tableGrid = 'off';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const tableOf = (id: string, directory: FeatureFlagGate = 'on') => {
    renderTab(id, directory);
    return container.querySelector('[data-table]')?.getAttribute('data-table');
  };

  it('hands every table tab the grid layout while the flag is on', () => {
    flags.tableGrid = 'on';
    for (const id of TABLE_TABS) expect(tableOf(id), id).toBe('grid');
    // The machine's local accounts, where the tenant has no directory.
    expect(tableOf('local-accounts', 'off')).toBe('grid');
    expect(container.textContent).toBe('local accounts');
  });

  it('keeps every table tab on card rows while the flag is off', () => {
    flags.tableGrid = 'off';
    for (const id of TABLE_TABS) expect(tableOf(id), id).toBe('cards');
    expect(tableOf('local-accounts', 'off')).toBe('cards');
  });

  it('draws every table tab in its loading form, on card rows, while the flag is read', () => {
    flags.tableGrid = 'loading';
    for (const id of TABLE_TABS) expect(tableOf(id), id).toBe('cards, loading');
    expect(tableOf('local-accounts', 'off')).toBe('cards, loading');
  });
});

/** A `?tab=` link opens its tab where it is shown; `users` from before Local Accounts was its own tab opens that tab. */
describe('resolveDeviceTab', () => {
  it('opens a visible tab as asked', () => {
    expect(resolveDeviceTab('users', ['overview', 'users', 'local-accounts'], 'overview')).toBe('users');
    expect(resolveDeviceTab('local-accounts', ['overview', 'local-accounts'], 'overview')).toBe('local-accounts');
  });

  it('opens Local Accounts for a users link where Users is not shown', () => {
    expect(resolveDeviceTab('users', ['overview', 'local-accounts'], 'overview')).toBe('local-accounts');
  });

  it('falls back for any other tab that is not shown', () => {
    expect(resolveDeviceTab('directory', ['overview', 'local-accounts'], 'overview')).toBe('overview');
    expect(resolveDeviceTab('users', ['overview'], 'overview')).toBe('overview');
  });
});

describe('device tabs by permission', () => {
  beforeEach(() => {
    flags.phase2 = 'on';
    flags.auditLog = 'on';
    container = document.createElement('div');
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    flags.auditLog = 'off';
  });

  it.each<[Permission, string[]]>([
    ['SOFTWARE_VIEW', ['vulnerabilities', 'software']],
    ['INCIDENTS_VIEW', ['incidents']],
    ['MONITORING_VIEW', ['policies']],
    ['TICKETS_VIEW', ['tickets']],
    ['CLOUD_TENANTS_VIEW', ['users', 'directory']],
    ['REMOTE_SESSIONS_VIEW', ['remote-sessions']],
    ['KNOWLEDGE_BASE_VIEW', ['assigned-articles']],
    ['AUDIT_LOG_VIEW', ['activity']],
    ['CUSTOMERS_VIEW', []],
  ])('without %s leaves out %j, and nothing else', (view, gone) => {
    const whole = tabIds('on') ?? [];
    person.me = everythingBut(view);
    const left = tabIds('on') ?? [];
    expect(whole.filter(id => !left.includes(id)).sort()).toEqual([...gone].sort());
    expect(gone.map(deviceTabView)).toEqual(gone.map(() => view));
  });

  it("keeps the device's own tabs for a person with View on Devices alone, Overview first", () => {
    person.me = { permissions: ['DEVICES_VIEW'] };
    const left = tabIds('on') ?? [];
    expect(left[0]).toBe('overview');
    expect(left.filter(Boolean).map(deviceTabView)).toEqual(left.filter(Boolean).map(() => undefined));
  });

  it('keeps every tab in its place while /me is read', () => {
    const whole = tabIds('on');
    person.me = null;
    expect(tabIds('on')).toEqual(whole);
  });
});
