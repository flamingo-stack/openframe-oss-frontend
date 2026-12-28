'use client';

import {
  AlertTriangleIcon,
  BookBookmarkIcon,
  BrainIcon,
  ChatsIcon,
  ClipboardListIcon,
  ClockHistoryIcon,
  FileContentIcon,
  MonitorIcon,
  MonitorShieldIcon,
  ShieldCheckIcon,
  TagIcon,
  UsersGroupIcon,
  UsersIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ComponentType } from 'react';
import { CustomerIncidentSettingsTab } from '@/app/(app)/incidents/incident-settings/customer-incident-settings-tab';
import { AssignedArticlesTab } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-tab';
import { customerArticlesTarget } from '@/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-target';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';
import { BETA_BADGE } from '@/lib/beta-badge';
import type { CustomerDetailTab } from '@/lib/routes';
import type { CustomerDetails } from '../../hooks/use-customer-details';
import { isArchivedCustomer } from '../../utils/map-organization';
import { CustomerCustomAiAssistantTab } from './customer-custom-ai-assistant-tab';
import { CustomerDetailsTab } from './customer-details-tab';
import { CustomerDeviceGuardrailsTab } from './customer-device-guardrails-tab';
import { CustomerDevicesTab } from './customer-devices-tab';
import { CustomerGroupsTab } from './customer-groups-tab';
import { CustomerGuardrailsTab } from './customer-guardrails-tab';
import { CustomerLogsTab } from './customer-logs-tab';
import { CustomerMemoryTab } from './customer-memory-tab';
import { CustomerTicketsTab } from './customer-tickets-tab';
import { CustomerUsersTab } from './customer-users-tab';
import { CustomerWorktimeTab } from './customer-worktime-tab';

export interface CustomerTabProps {
  /** Known from the URL before the customer loads, so a tab that needs only the id starts its own read at once. */
  organizationId: string;
  /** `null` while the customer loads: a tab that reads it draws its own loading state. */
  organization: CustomerDetails | null;
}

// Module-level wrapper components keep their function identities stable across
// renders — required so React doesn't unmount/mount the active tab whenever
// the parent re-renders, and so TabNavigation's internal effect (which depends
// on the `tabs` reference) doesn't briefly reset the active tab during a
// navigation transition.

function DevicesTab({ organizationId }: CustomerTabProps) {
  return <CustomerDevicesTab organizationId={organizationId} />;
}

// Users and Groups: while the customer loads the page holds its tabs in a loading scope, where they read nothing, so a
// `null` customer needs no state of its own here.
function UsersTab({ organizationId, organization }: CustomerTabProps) {
  return <CustomerUsersTab organizationId={organizationId} archived={isArchivedCustomer(organization)} />;
}

function GroupsTab({ organizationId, organization }: CustomerTabProps) {
  return <CustomerGroupsTab organizationId={organizationId} archived={isArchivedCustomer(organization)} />;
}

function TicketsTab({ organizationId }: CustomerTabProps) {
  return <CustomerTicketsTab organizationId={organizationId} />;
}

function LogsTab({ organizationId }: CustomerTabProps) {
  return <CustomerLogsTab organizationId={organizationId} />;
}

function WorktimeTab({ organization }: CustomerTabProps) {
  return <CustomerWorktimeTab organization={organization} />;
}

function DetailsTab({ organization }: CustomerTabProps) {
  return <CustomerDetailsTab organization={organization} />;
}

function CustomAiAssistantTab({ organizationId }: CustomerTabProps) {
  return <CustomerCustomAiAssistantTab organizationId={organizationId} />;
}

function GuardrailsTab({ organizationId }: CustomerTabProps) {
  return <CustomerGuardrailsTab organizationId={organizationId} />;
}

function DeviceGuardrailsTab({ organizationId, organization }: CustomerTabProps) {
  return <CustomerDeviceGuardrailsTab organizationId={organizationId} customerName={organization?.name || undefined} />;
}

function MemoryTab({ organizationId, organization }: CustomerTabProps) {
  return <CustomerMemoryTab organizationId={organizationId} organizationName={organization?.name ?? null} />;
}

function ArticlesTab({ organizationId }: CustomerTabProps) {
  return <AssignedArticlesTab target={customerArticlesTarget(organizationId)} />;
}

function IncidentSettingsTab({ organizationId, organization }: CustomerTabProps) {
  return <CustomerIncidentSettingsTab organizationId={organizationId} customerName={organization?.name || undefined} />;
}

// `satisfies` links these ids to the route registry's tab union — renaming a
// tab in TAB_IDS.customerDetails without updating them fails tsc.
export const CUSTOM_AI_ASSISTANT_TAB_ID = 'custom-ai-assistant' satisfies CustomerDetailTab;
export const CUSTOMER_GUARDRAILS_TAB_ID = 'customer-ai-guardrails' satisfies CustomerDetailTab;
export const CUSTOMER_DEVICE_GUARDRAILS_TAB_ID = 'customer-device-guardrails' satisfies CustomerDetailTab;
export const CUSTOMER_USERS_TAB_ID = 'users' satisfies CustomerDetailTab;
export const CUSTOMER_GROUPS_TAB_ID = 'user-groups' satisfies CustomerDetailTab;
export const CUSTOMER_MEMORY_TAB_ID = 'memory' satisfies CustomerDetailTab;
export const CUSTOMER_INCIDENT_SETTINGS_TAB_ID = 'incident-settings' satisfies CustomerDetailTab;

const DEVICES_TAB: TabItem = { id: 'devices', label: 'Devices', icon: MonitorIcon, component: DevicesTab };

// After Devices (Figma 733:98943, 733:99271). Behind `tenant-management-v2`, SaaS only.
const USERS_TAB: TabItem = { id: CUSTOMER_USERS_TAB_ID, label: 'Users', icon: UsersIcon, component: UsersTab };
const GROUPS_TAB: TabItem = { id: CUSTOMER_GROUPS_TAB_ID, label: 'Groups', icon: UsersGroupIcon, component: GroupsTab };

const BASE_CUSTOMER_TABS: TabItem[] = [
  { id: 'tickets', label: 'Tickets', icon: TagIcon, component: TicketsTab },
  { id: 'logs', label: 'Logs', icon: ClipboardListIcon, component: LogsTab },
  { id: 'worktime', label: 'Worktime', icon: ClockHistoryIcon, component: WorktimeTab },
  { id: 'details', label: 'Details', icon: FileContentIcon, component: DetailsTab },
];

const CUSTOM_AI_ASSISTANT_TAB: TabItem = {
  id: CUSTOM_AI_ASSISTANT_TAB_ID,
  label: 'Customer AI Configuration',
  icon: ChatsIcon,
  component: CustomAiAssistantTab,
};

const CUSTOMER_GUARDRAILS_TAB: TabItem = {
  id: CUSTOMER_GUARDRAILS_TAB_ID,
  label: 'Customer AI Guardrails',
  icon: ShieldCheckIcon,
  component: GuardrailsTab,
};

const CUSTOMER_DEVICE_GUARDRAILS_TAB: TabItem = {
  id: CUSTOMER_DEVICE_GUARDRAILS_TAB_ID,
  label: 'Customer Device Guardrails',
  icon: MonitorShieldIcon,
  component: DeviceGuardrailsTab,
};

// Mingo Memory (SaaS, `ai-mingo-conversation-memory-management`): what Mingo keeps about the customer.
const MEMORY_TAB: TabItem = {
  id: CUSTOMER_MEMORY_TAB_ID,
  label: 'Memory',
  icon: BrainIcon,
  badge: BETA_BADGE,
  component: MemoryTab,
};

// With grouped incidents (`incident-groups`): per section, the tenant's Incident Settings or the customer's own.
const INCIDENT_SETTINGS_TAB: TabItem = {
  id: CUSTOMER_INCIDENT_SETTINGS_TAB_ID,
  label: 'Incident Settings',
  icon: AlertTriangleIcon,
  badge: BETA_BADGE,
  component: IncidentSettingsTab,
};

const ASSIGNED_ARTICLES_TAB: TabItem = {
  id: 'assigned-articles' satisfies CustomerDetailTab,
  label: 'Assigned Articles',
  icon: BookBookmarkIcon,
  component: ArticlesTab,
};

// Superset used to resolve the active tab's component regardless of visibility.
const ALL_CUSTOMER_TABS: TabItem[] = [
  DEVICES_TAB,
  USERS_TAB,
  GROUPS_TAB,
  ...BASE_CUSTOMER_TABS,
  CUSTOM_AI_ASSISTANT_TAB,
  CUSTOMER_GUARDRAILS_TAB,
  CUSTOMER_DEVICE_GUARDRAILS_TAB,
  MEMORY_TAB,
  INCIDENT_SETTINGS_TAB,
  ASSIGNED_ARTICLES_TAB,
];

/**
 * The View each tab's own requests need, as the backend checks them (RBAC, CU-17tkuw6b73x). Users and Details need no
 * more than the page (Customers), and Logs is open to every staff member. Device Guardrails holds two settings with a
 * View each, so its own gate reads them (`useCustomerDeviceGuardrailsGate`).
 */
const CUSTOMER_TAB_VIEW: Partial<Record<CustomerDetailTab, Permission>> = {
  devices: 'DEVICES_VIEW',
  [CUSTOMER_GROUPS_TAB_ID]: 'CLOUD_TENANTS_VIEW',
  tickets: 'TICKETS_VIEW',
  worktime: 'TIME_ENTRIES_VIEW',
  [CUSTOM_AI_ASSISTANT_TAB_ID]: 'SETTINGS_VIEW',
  [CUSTOMER_GUARDRAILS_TAB_ID]: 'SETTINGS_VIEW',
  [CUSTOMER_MEMORY_TAB_ID]: 'MINGO_VIEW',
  [CUSTOMER_INCIDENT_SETTINGS_TAB_ID]: 'INCIDENTS_VIEW',
  'assigned-articles': 'KNOWLEDGE_BASE_VIEW',
};

/** The View a tab needs beyond the page's own; `undefined`: none. */
export const customerTabView = (tabId: string): Permission | undefined => CUSTOMER_TAB_VIEW[tabId as CustomerDetailTab];

interface CustomerTabsVisibility {
  /** The customer's directory users and groups (saas-tenant, `useTenantManagementV2Gate` on). */
  showDirectory: boolean;
  /** Customer AI configuration view (saas-tenant: per-org settings live in the saas-ai-agent). */
  showCustomAiAssistant: boolean;
  /** Read-only guardrails view (saas-tenant, same reason). */
  showGuardrails: boolean;
  /** Remote access permission and lock screen message (`useCustomerDeviceGuardrailsGate`). */
  showDeviceGuardrails: boolean;
  /** Mingo Memory (saas-tenant, `ai-mingo-conversation-memory-management` on). */
  showMemory: boolean;
  /** The customer's Incident Settings (`incident-groups` gate). */
  showIncidentSettings: boolean;
  /** What the person may see (`usePermissionLookup`): a tab whose View they do not have is left out. */
  access: (permission: Permission) => PermissionGate;
}

/**
 * Tabs shown for a customer — Devices, Users and Groups when gated in, base tabs, the gated AI tabs, Memory, Incident
 * Settings when gated in, then Assigned Articles; of these, the ones the person has the View for (`CUSTOMER_TAB_VIEW`).
 * Never empty: Logs and Details need none.
 */
export const getCustomerTabs = ({
  showDirectory,
  showCustomAiAssistant,
  showGuardrails,
  showDeviceGuardrails,
  showMemory,
  showIncidentSettings,
  access,
}: CustomerTabsVisibility): TabItem[] =>
  [
    DEVICES_TAB,
    ...(showDirectory ? [USERS_TAB, GROUPS_TAB] : []),
    ...BASE_CUSTOMER_TABS,
    ...(showCustomAiAssistant ? [CUSTOM_AI_ASSISTANT_TAB] : []),
    ...(showGuardrails ? [CUSTOMER_GUARDRAILS_TAB] : []),
    ...(showDeviceGuardrails ? [CUSTOMER_DEVICE_GUARDRAILS_TAB] : []),
    ...(showMemory ? [MEMORY_TAB] : []),
    ...(showIncidentSettings ? [INCIDENT_SETTINGS_TAB] : []),
    ASSIGNED_ARTICLES_TAB,
  ].filter(tab => {
    const view = customerTabView(tab.id);
    return !view || access(view) !== 'denied';
  });

export const getCustomerTab = (tabId: string): TabItem | undefined => ALL_CUSTOMER_TABS.find(tab => tab.id === tabId);

export const getCustomerTabComponent = (tabId: string): ComponentType<CustomerTabProps> | null => {
  const tab = getCustomerTab(tabId);
  return (tab?.component as ComponentType<CustomerTabProps>) || null;
};
