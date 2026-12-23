import type { Permission } from '@/lib/access';
import type { DeviceDetailTab } from '@/lib/routes';

/**
 * The View each tab's own requests need beyond the page's (Devices), as the backend checks them (RBAC,
 * CU-17tkuw6b73x). Incidents, Remote Sessions, Activity and the directory's two tabs also ask for theirs in their own
 * gate, which other pages share.
 */
const DEVICE_TAB_VIEW: Partial<Record<DeviceDetailTab, Permission>> = {
  vulnerabilities: 'SOFTWARE_VIEW',
  incidents: 'INCIDENTS_VIEW',
  policies: 'MONITORING_VIEW',
  tickets: 'TICKETS_VIEW',
  users: 'CLOUD_TENANTS_VIEW',
  directory: 'CLOUD_TENANTS_VIEW',
  software: 'SOFTWARE_VIEW',
  'remote-sessions': 'REMOTE_SESSIONS_VIEW',
  'assigned-articles': 'KNOWLEDGE_BASE_VIEW',
  activity: 'AUDIT_LOG_VIEW',
};

/** The View a tab needs beyond the page's own; `undefined`: none. */
export const deviceTabView = (tabId: string): Permission | undefined => DEVICE_TAB_VIEW[tabId as DeviceDetailTab];
