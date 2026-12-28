'use client';

import { normalizeOSType } from '@flamingo-stack/openframe-frontend-core';
import {
  AddressBookIcon,
  AlertTriangleIcon,
  BookBookmarkIcon,
  // BracketCurlyEllipsisVrIcon, // Queries tab temporarily disabled
  BracketSquareCheckIcon,
  ClipboardListIcon,
  ComputerMouseIcon,
  FolderShieldIcon,
  LayersIcon,
  HardDrivesIcon,
  Hierarchy02Icon,
  Menu02Icon,
  ShieldCheckIcon,
  ShieldIcon,
  TagIcon,
  TerminalBrowserIcon,
  TerminalMonitorIcon,
  UserIcon,
  UsersIcon,
  WebDesignIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, type TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { createContext, useContext } from 'react';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { useIncidentsGate } from '@/app/(app)/incidents/hooks/use-incidents-gate';
import { AssignedArticlesTab } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-tab';
import { deviceArticlesTarget } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-target';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { usePermissionLookup } from '@/app/hooks/use-permission-gate';
import { type TableLayout, tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { BETA_BADGE } from '@/lib/beta-badge';
import { drawsNewForm, type FeatureFlagGate } from '@/lib/feature-flags';
import type { DeviceDetailTab } from '@/lib/routes';
import { useSessionRecordingsGate } from '../../hooks/use-session-recordings-gate';
import type { Device } from '../../types/device.types';
import { ActivityTab } from './activity-tab';
import { AgentsTab } from './agents-tab';
import { DeviceLogsTab } from './device-logs/device-logs-tab';
import { deviceTabView } from './device-tab-view';
import { DirectoryTab } from './directory-tab';
import { DirectoryUsersTab } from './directory-users-tab';
import { HardwareTab } from './hardware-tab';
import { IncidentsTab } from './incidents-tab';
import { MdmProfilesTab } from './mdm-profiles-tab';
import { NetworkTab } from './network-tab';
import { OsTab } from './os-tab';
import { OverviewTab } from './overview-tab';
import { PoliciesTab } from './policies-tab';
// import { QueriesTab } from './queries-tab'; // Queries tab temporarily disabled
import { RemoteSessionsTab } from './remote-sessions-tab';
import { SecurityTab } from './security-tab';
import { SoftwareTab } from './software-tab';
import { TicketsTab } from './tickets-tab';
import { UsersTab } from './users-tab';
import { VulnerabilitiesTab } from './vulnerabilities-tab';

// Module-level, so its identity is stable across renders (TabContent would remount the tab otherwise).
function ArticlesTab({ device }: { device: Device | null }) {
  return (
    <LoadingWhen loading={!device?.machineId}>
      <AssignedArticlesTab target={device?.machineId ? deviceArticlesTarget(device.machineId) : null} />
    </LoadingWhen>
  );
}

/**
 * The layout a device tab's table draws, behind the app's one table flag (`data-table-grid`): the grid table when it
 * is on, card rows when it is off. While the flag is read the tab draws its loading form (`tableLoading`), so a table
 * never draws one layout and swaps to the other.
 */
function useDeviceTableLayout(): { tableLayout: TableLayout; tableLoading: boolean } {
  const gate = useTableGridGate();
  return { tableLayout: tableLayoutFor(gate), tableLoading: gate === 'loading' };
}

// The tabs whose table takes the flag's layout, module-level for a stable identity (as the gated tabs below).
function TableVulnerabilitiesTab({ device }: { device: Device | null }) {
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={tableLoading}>
      <VulnerabilitiesTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

function TableSoftwareTab({ device }: { device: Device | null }) {
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={tableLoading}>
      <SoftwareTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

/**
 * The machine's own accounts, always under their own name: the local accounts table, in the flag's layout. Where the
 * tenant has a directory it sits beside the directory's Users; where it has none it is the only accounts tab.
 */
function TableLocalAccountsTab({ device }: { device: Device | null }) {
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={tableLoading}>
      <UsersTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

function TableTicketsTab({ device }: { device: Device | null }) {
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={tableLoading}>
      <TicketsTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

// The gated tabs, module-level for a stable identity: while the gate is read the tab is shown and its panel draws its
// loading form (always mounted, so nothing remounts when the gate answers); 'off' removes the tab in `useDeviceTabs`.
function GatedIncidentsTab({ device }: { device: Device | null }) {
  return (
    <LoadingWhen loading={useIncidentsGate() === 'loading'}>
      <IncidentsTab device={device} />
    </LoadingWhen>
  );
}

function GatedRemoteSessionsTab({ device }: { device: Device | null }) {
  const recordingsGate = useSessionRecordingsGate();
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={recordingsGate === 'loading' || tableLoading}>
      <RemoteSessionsTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

/**
 * The page's one read of `useDirectoryGate`, so that the tab bar and the tab under it cannot disagree. A tab mounts per
 * open; with its own read it would draw a loading form each time, however settled the answer. Off without a provider:
 * no directory, so no Users tab.
 */
export const DeviceDirectoryGateContext = createContext<FeatureFlagGate>('off');

/**
 * The directory's users (D30). `useDeviceTabs` shows this tab only where the tenant has a directory (or, on SaaS, while
 * the flags or the synced-connection count are out, when the directory users wait in their loading form); the machine's
 * own accounts are always the Local Accounts tab.
 */
function GatedUsersTab({ device }: { device: Device | null }) {
  const gate = useContext(DeviceDirectoryGateContext);
  const { tableLayout, tableLoading } = useDeviceTableLayout();
  return (
    <LoadingWhen loading={gate === 'loading' || tableLoading}>
      <DirectoryUsersTab device={device} tableLayout={tableLayout} />
    </LoadingWhen>
  );
}

function GatedDirectoryTab({ device }: { device: Device | null }) {
  return (
    <LoadingWhen loading={useContext(DeviceDirectoryGateContext) === 'loading'}>
      <DirectoryTab device={device} />
    </LoadingWhen>
  );
}

// `satisfies` links each gated id to the route registry's tab union — renaming it in
// TAB_IDS.deviceDetails without updating this fails tsc.
export const REMOTE_SESSIONS_TAB_ID = 'remote-sessions' satisfies DeviceDetailTab;
const INCIDENTS_TAB_ID = 'incidents' satisfies DeviceDetailTab;
const DEVICE_LOGS_TAB_ID = 'device-logs' satisfies DeviceDetailTab;
const DIRECTORY_TAB_ID = 'directory' satisfies DeviceDetailTab;
const USERS_TAB_ID = 'users' satisfies DeviceDetailTab;
const LOCAL_ACCOUNTS_TAB_ID = 'local-accounts' satisfies DeviceDetailTab;
const ACTIVITY_TAB_ID = 'activity' satisfies DeviceDetailTab;
const MDM_TAB_ID = 'mdm' satisfies DeviceDetailTab;
/** Windows enrolls; a Mac's tab says that Apple MDM is not here yet. */
const MDM_TAB_OS = new Set<string | undefined>(['WINDOWS', 'MACOS']);

/** The audit log's gate is not on everywhere: a link to the tab keeps it, in its loading form, while the gate is read. */
function GatedActivityTab({ device }: { device: Device | null }) {
  return (
    <LoadingWhen loading={useAuditLogGate() === 'loading'}>
      <ActivityTab device={device} />
    </LoadingWhen>
  );
}

function TableMdmProfilesTab({ device }: { device: Device | null }) {
  return (
    <TableLayoutScope>
      <MdmProfilesTab device={device} />
    </TableLayoutScope>
  );
}

/** Every tab, gated ones included — `useDeviceTabs` narrows it to the visible set. */
export const ALL_DEVICE_TABS: TabItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: Menu02Icon,
    component: OverviewTab,
  },
  {
    id: 'vulnerabilities',
    label: 'Vulnerabilities',
    icon: BracketSquareCheckIcon,
    component: TableVulnerabilitiesTab,
  },
  {
    id: INCIDENTS_TAB_ID,
    label: 'Incidents',
    icon: AlertTriangleIcon,
    badge: BETA_BADGE,
    component: GatedIncidentsTab,
  },
  {
    id: 'policies',
    label: 'Policies',
    icon: FolderShieldIcon,
    component: PoliciesTab,
  },
  // Queries tab temporarily disabled.
  // {
  //   id: 'queries',
  //   label: 'Queries',
  //   icon: BracketCurlyEllipsisVrIcon,
  //   component: QueriesTab,
  // },
  {
    id: 'security',
    label: 'Security',
    icon: ShieldIcon,
    component: SecurityTab,
  },
  { id: MDM_TAB_ID, label: 'MDM', icon: LayersIcon, badge: BETA_BADGE, component: TableMdmProfilesTab },
  {
    id: 'agents',
    label: 'Tools',
    icon: TerminalBrowserIcon,
    component: AgentsTab,
  },
  {
    id: 'tickets',
    label: 'Tickets',
    icon: TagIcon,
    component: TableTicketsTab,
  },
  {
    id: 'hardware',
    label: 'Hardware',
    icon: HardDrivesIcon,
    component: HardwareTab,
  },
  {
    id: 'os',
    label: 'OS',
    icon: TerminalMonitorIcon,
    component: OsTab,
  },
  { id: 'network', label: 'Network', icon: Hierarchy02Icon, component: NetworkTab },
  {
    id: USERS_TAB_ID,
    label: 'Users',
    icon: UsersIcon,
    component: GatedUsersTab,
  },
  {
    id: LOCAL_ACCOUNTS_TAB_ID,
    label: 'Local Accounts',
    icon: UserIcon,
    component: TableLocalAccountsTab,
  },
  {
    id: DIRECTORY_TAB_ID,
    label: 'Directory',
    icon: AddressBookIcon,
    component: GatedDirectoryTab,
  },
  {
    id: 'software',
    label: 'Software',
    icon: WebDesignIcon,
    component: TableSoftwareTab,
  },
  {
    id: DEVICE_LOGS_TAB_ID,
    label: 'Device Logs',
    icon: ClipboardListIcon,
    // Shipped behind its flag — the same stamp the sidebar puts on flagged modules.
    badge: BETA_BADGE,
    component: DeviceLogsTab,
  },
  {
    id: REMOTE_SESSIONS_TAB_ID,
    label: 'Remote Sessions',
    // The Figma glyph is named "computer-mouse" - the same icon the Remote
    // Control header button uses.
    icon: ComputerMouseIcon,
    component: GatedRemoteSessionsTab,
  },
  {
    id: 'assigned-articles',
    label: 'Assigned Articles',
    icon: BookBookmarkIcon,
    component: ArticlesTab,
  },
  {
    id: ACTIVITY_TAB_ID,
    label: 'Activity',
    icon: ShieldCheckIcon,
    // The audit trail's new tab, last (design doc #56): the stamp says so until it is a familiar one.
    badge: 'New',
    component: GatedActivityTab,
  },
];

/**
 * Tabs shown for a device. Remote Sessions is gated on the session recordings
 * gate (same pattern as `getCustomerTabs`), Incidents on the Incidents page's gate.
 * Only 'off' hides a tab: while a gate is read the tab keeps its place (most
 * tenants have the feature) and its panel draws its loading form. MDM is the
 * exception: it belongs to Windows devices and Macs alone, so it waits for its gate and the
 * device's OS rather than showing on every device first. Directory is
 * Tenant Management Phase 2's, on in every SaaS environment (`drawsNewForm`): it
 * keeps its place while the flags are read and while the synced-connection count is
 * out, and goes where the tenant has no directory. Users (the directory's users)
 * goes with it. Local Accounts, the machine's own accounts, is always shown under
 * that name. Activity is the audit log's (`useAuditLogGate`), off for most tenants:
 * while the gate is read only a link to it (`requested`, the URL's tab) keeps it, so
 * the strip never draws a tab that then goes. A tab whose View the person does not have
 * is left out (`deviceTabView`); while that is read it keeps its place, as most people
 * have it, and the page holds its panel (`ViewGate`).
 */
export function useDeviceTabs(
  directoryGate: FeatureFlagGate,
  { osType, requested }: { osType?: string | null; requested?: string } = {},
): TabItem[] {
  const recordingsGate = useSessionRecordingsGate();
  const incidentsGate = useIncidentsGate();
  const auditGate = useAuditLogGate();
  const phase2 = useTenantManagementV2Gate();
  const mdmGate = useWindowsMdmProfilesGate();
  const access = usePermissionLookup();
  const mayView = (tabId: string) => {
    const view = deviceTabView(tabId);
    return !view || access(view) !== 'denied';
  };
  const hasDirectory = drawsNewForm(phase2) && directoryGate !== 'off';
  const hasActivity = auditGate === 'on' || (auditGate === 'loading' && requested === ACTIVITY_TAB_ID);
  return ALL_DEVICE_TABS.filter(
    tab =>
      (tab.id !== MDM_TAB_ID || (mdmGate === 'on' && MDM_TAB_OS.has(normalizeOSType(osType ?? undefined)))) &&
      (tab.id !== REMOTE_SESSIONS_TAB_ID || recordingsGate !== 'off') &&
      (tab.id !== INCIDENTS_TAB_ID || incidentsGate !== 'off') &&
      (tab.id !== ACTIVITY_TAB_ID || hasActivity) &&
      mayView(tab.id) &&
      ((tab.id !== DIRECTORY_TAB_ID && tab.id !== USERS_TAB_ID) || hasDirectory),
  );
}

/**
 * The tab a `?tab=` opens among the visible ones, else `fallback`. `users` was the local accounts' tab on a tenant
 * without a directory, so a link to it from then opens Local Accounts wherever Users is not shown.
 */
export function resolveDeviceTab(requested: string, visibleIds: readonly string[], fallback: string): string {
  if (visibleIds.includes(requested)) return requested;
  if (requested === USERS_TAB_ID && visibleIds.includes(LOCAL_ACCOUNTS_TAB_ID)) return LOCAL_ACCOUNTS_TAB_ID;
  return fallback;
}
