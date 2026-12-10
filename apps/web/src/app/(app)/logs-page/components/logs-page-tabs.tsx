'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { ClipboardListIcon, ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { type LogsTab, TAB_IDS } from '@/lib/routes';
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
 * What a tab switch drops: both tabs' search, filters, time and pager, so the tab opened starts clean and a link
 * carries one tab's state. The viewer's auto-refresh interval (`refresh`) stays.
 */
export const LOGS_PAGE_TAB_RESET_KEYS: readonly string[] = [...LOGS_TAB_URL_KEYS, ...AUDIT_URL_KEYS];

const LOGS_PAGE_TABS = [
  { id: 'logs', label: 'Logs', icon: ClipboardListIcon },
  { id: 'audit', label: 'Audit log', icon: ShieldCheckIcon, badge: 'New', tooltip: AUDIT_LOG_TAB_TOOLTIP },
] satisfies (TabItem & { id: LogsTab })[];

const toLogsTab = (value: string): LogsTab | undefined => TAB_IDS.logs.find(id => id === value);

/**
 * The Logs page's open tab (`?tab=audit`; none: Logs). The Audit log tab exists only where its gate is on: elsewhere
 * the page is the Logs tab, whatever the URL says. A switch is a new history entry and drops the other tab's params.
 */
export function useLogsPageTab(gate: FeatureFlagGate): { tab: LogsTab; setTab: (next: LogsTab) => void } {
  const { params, setParam } = useApiParams(LOGS_PAGE_PARAMS, {
    resetKeys: LOGS_PAGE_TAB_RESET_KEYS,
    resetHistory: 'push',
  });
  const tab: LogsTab = gate === 'off' ? 'logs' : (toLogsTab(params.tab) ?? 'logs');
  const setTab = (next: LogsTab) => {
    if (next !== tab) setParam('tab', next, { history: 'push' });
  };
  return { tab, setTab };
}

interface LogsPageTabBarProps {
  gate: FeatureFlagGate;
  tab: LogsTab;
  onTabChange: (tab: LogsTab) => void;
}

/**
 * "Logs | Audit log": drawn in both shells wherever the audit log may be on. While its gate is read the bar draws its
 * loading form (never an Audit log tab that may then go); where the gate is off there is no bar, and the page is the
 * Logs tab as it always was.
 */
export function LogsPageTabBar({ gate, tab, onTabChange }: LogsPageTabBarProps) {
  if (gate === 'off') return null;
  return (
    <TabNavigation
      urlSync={false}
      activeTab={tab}
      tabs={LOGS_PAGE_TABS}
      onTabChange={id => {
        const next = toLogsTab(id);
        if (next) onTabChange(next);
      }}
      loading={gate === 'loading'}
    />
  );
}
