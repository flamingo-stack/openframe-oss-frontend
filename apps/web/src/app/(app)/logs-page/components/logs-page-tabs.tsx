'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import {
  ClipboardListIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { type LogsTab, TAB_IDS } from '@/lib/routes';
import { ACCESS_CHANGES_URL_KEYS } from '../access-changes/lib/access-changes-params';
import { AUDIT_URL_KEYS } from '../audit/lib/audit-filters';
import { LOGS_TABLE_PARAM_SCHEMA } from './logs-table';

/** The Audit log tab's line under the page title: what the list can reach (design doc audit-trail, 8 Dec). */
export const AUDIT_LOG_SUBTITLE =
  'Audit log: the last 92 days are searchable here; older events are in the archive and download as one file.';

/**
 * The Audit log tab's note: what the log is, who sees it, and that viewing it is an event too (the prototype's text,
 * 8 Dec). It stands in for the access line Settings › Audit Log would have carried.
 */
export const AUDIT_LOG_TAB_TOOLTIP =
  'New: the audit log — who did what across OpenFrame and its tools. Every technician in the tenant sees it, until ' +
  'Full RBAC. Viewing the log is an event too ("Audit log viewed"): at most once an hour per person, the latest view ' +
  'of the hour.';

export const LOGS_PAGE_PARAMS = defineParamSchema({
  tab: { type: 'string', default: 'logs' },
});

/** The Logs tab's keys in the page's URL (unprefixed: the Logs page's table owns the query string), its pager's too. */
export const LOGS_TAB_URL_KEYS: readonly string[] = [...Object.keys(LOGS_TABLE_PARAM_SCHEMA), ...CURSOR_PAGER_KEYS];

/**
 * What a tab switch drops: every tab's search, filters, time and pager, so the tab opened starts clean and a link
 * carries one tab's state. The viewer's auto-refresh interval (`refresh`) stays.
 */
export const LOGS_PAGE_TAB_RESET_KEYS: readonly string[] = [
  ...LOGS_TAB_URL_KEYS,
  ...AUDIT_URL_KEYS,
  ...ACCESS_CHANGES_URL_KEYS,
];

/** The note on the Access changes tab: what it lists, and where the same lines also go. */
export const ACCESS_CHANGES_TAB_TOOLTIP =
  'New: every change to who a person is (a profile made, an account linked or unlinked, a contact added or removed, ' +
  'a decision on Left out or a possible duplicate), with who made it. Each one is also an event in Logs.';

/**
 * The gates of the tabs beside Logs: the Audit log's (`useAuditLogGate`) and Access changes' (`useClientIdentityGate`,
 * CONTRACT.md 0.12 §7).
 */
export interface LogsPageGates {
  audit: FeatureFlagGate;
  accessChanges: FeatureFlagGate;
}

// TODO(FE question #18, design): a name for the tab of today's log; it stays "Logs" until design names it.
const LOGS_PAGE_TABS = [
  { id: 'logs', label: 'Logs', icon: ClipboardListIcon },
  { id: 'audit', label: 'Audit log', icon: ShieldCheckIcon, badge: 'New', tooltip: AUDIT_LOG_TAB_TOOLTIP },
  {
    id: 'access-changes',
    label: 'Access changes',
    icon: UserCheckIcon,
    badge: 'New',
    tooltip: ACCESS_CHANGES_TAB_TOOLTIP,
  },
] satisfies (TabItem & { id: LogsTab })[];

const toLogsTab = (value: string): LogsTab | undefined => TAB_IDS.logs.find(id => id === value);

/** The gate of a tab beside Logs; Logs itself is always there. */
function gateOf(tab: LogsTab, gates: LogsPageGates): FeatureFlagGate {
  if (tab === 'audit') return gates.audit;
  if (tab === 'access-changes') return gates.accessChanges;
  return 'on';
}

/**
 * The Logs page's open tab (`?tab=audit`, `?tab=access-changes`; none: Logs). A tab beside Logs exists only where its
 * gate is on: elsewhere the page is the Logs tab, whatever the URL says. A switch is a new history entry and drops the
 * other tabs' params.
 */
export function useLogsPageTab(gates: LogsPageGates): { tab: LogsTab; setTab: (next: LogsTab) => void } {
  const { params, setParam } = useApiParams(LOGS_PAGE_PARAMS, {
    resetKeys: LOGS_PAGE_TAB_RESET_KEYS,
    resetHistory: 'push',
  });
  const asked = toLogsTab(params.tab) ?? 'logs';
  const tab: LogsTab = gateOf(asked, gates) === 'off' ? 'logs' : asked;
  const setTab = (next: LogsTab) => {
    if (next !== tab) setParam('tab', next, { history: 'push' });
  };
  return { tab, setTab };
}

interface LogsPageTabBarProps {
  gates: LogsPageGates;
  tab: LogsTab;
  onTabChange: (tab: LogsTab) => void;
}

/**
 * "Logs | Audit log | Access changes": drawn in both shells wherever a tab beside Logs may be on, each of those only
 * where its gate is. Where every gate is off there is no bar, and the page is the Logs tab as it always was. The flags
 * differ between environments, so while a gate is read the Logs tab draws no bar (one that may then go would move the
 * page); a link to a tab beside Logs keeps the bar's place, in its loading form.
 */
export function LogsPageTabBar({ gates, tab, onTabChange }: LogsPageTabBarProps) {
  const anyOn = gates.audit === 'on' || gates.accessChanges === 'on';
  const loading = gates.audit === 'loading' || gates.accessChanges === 'loading';
  if (!anyOn && !(loading && tab !== 'logs')) return null;
  return (
    <TabNavigation
      urlSync={false}
      activeTab={tab}
      tabs={LOGS_PAGE_TABS.filter(item => gateOf(item.id, gates) !== 'off')}
      onTabChange={id => {
        const next = toLogsTab(id);
        if (next) onTabChange(next);
      }}
      loading={loading}
    />
  );
}
