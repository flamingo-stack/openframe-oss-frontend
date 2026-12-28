import type { TabItem } from '@flamingo-stack/openframe-frontend-core';
import {
  AlertTriangleIcon,
  BellSnoozeIcon,
  CheckCircleIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { InsightStatus } from '@/generated/schema-enums';
import { type IncidentsTab, TAB_IDS } from '@/lib/routes';
import { pendingRowActions } from '../components/pending-row-actions';
import { groupTransitionsFrom } from './incident-group-transitions';

interface IncidentGroupTabView {
  title: string;
  icon: NonNullable<TabItem['icon']>;
  /** What the tab lists; a tab with more than one offers a Status filter. */
  statuses: readonly InsightStatus[];
  empty: { title: string; description: string };
}

/**
 * The grouped Incidents page's tabs. The ids are the per-finding page's, so a link keeps its tab when the flag
 * flips. A group cannot be archived (its mutations end at resolved), so the third tab holds the resolved incidents.
 */
export const INCIDENT_GROUP_TAB_VIEWS: Record<IncidentsTab, IncidentGroupTabView> = {
  current: {
    title: 'Current Incidents',
    icon: AlertTriangleIcon,
    statuses: [InsightStatus.NEW, InsightStatus.ACKNOWLEDGED],
    empty: { title: 'No incidents detected', description: 'Your monitored devices are all clear' },
  },
  snoozed: {
    title: 'Snoozed Incidents',
    icon: BellSnoozeIcon,
    statuses: [InsightStatus.SNOOZED],
    empty: { title: 'No snoozed incidents', description: 'Incidents you snooze wait here until they come back' },
  },
  archived: {
    title: 'Resolved Incidents',
    icon: CheckCircleIcon,
    statuses: [InsightStatus.RESOLVED],
    empty: { title: 'No resolved incidents', description: 'Incidents resolved by you or by OpenFrame are kept here' },
  },
};

/** Whether the tab's rows have a "…": a resolved incident takes no status move, so the third tab's have none. */
export function tabRowsHaveMenu(tab: IncidentsTab): boolean {
  return INCIDENT_GROUP_TAB_VIEWS[tab].statuses.some(status => groupTransitionsFrom(status).length > 0);
}

/** The tab's row-actions renderer while its rows are read: their "…", inert, where the loaded rows have one. */
export function pendingTabRowActions(tab: IncidentsTab) {
  return tabRowsHaveMenu(tab) ? pendingRowActions('Incident actions') : () => null;
}

export const INCIDENT_GROUP_TABS: TabItem[] = TAB_IDS.incidents.map(id => ({
  id,
  label: INCIDENT_GROUP_TAB_VIEWS[id].title,
  icon: INCIDENT_GROUP_TAB_VIEWS[id].icon,
}));
