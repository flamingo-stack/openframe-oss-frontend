import type { TabItem } from '@flamingo-stack/openframe-frontend-core';
import {
  AlertTriangleIcon,
  BellSnoozeIcon,
  CheckCircleIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { InsightStatus } from '@/generated/schema-enums';
import { type IncidentsTab, TAB_IDS } from '@/lib/routes';
import { INCIDENT_TAB_VIEWS } from '../components/incidents-tabs';

/** The tabs that list groups. `standalone` lists findings, so the per-finding table draws it. */
export type IncidentGroupsTab = Exclude<IncidentsTab, 'standalone'>;

interface IncidentGroupTabView {
  title: string;
  icon: NonNullable<TabItem['icon']>;
  /** What the tab lists; a tab with more than one offers a Status filter. */
  statuses: readonly InsightStatus[];
  empty: { title: string; description: string };
}

/**
 * The grouped Incidents page's tabs that list groups. The ids are the per-finding page's, so a link keeps its tab when the flag
 * flips. A group cannot be archived (its mutations end at resolved), so the third tab holds the resolved incidents.
 */
export const INCIDENT_GROUP_TAB_VIEWS: Record<IncidentGroupsTab, IncidentGroupTabView> = {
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

export const INCIDENT_GROUP_TABS: TabItem[] = TAB_IDS.incidents.map(id => {
  const view = id === 'standalone' ? INCIDENT_TAB_VIEWS[id] : INCIDENT_GROUP_TAB_VIEWS[id];
  return { id, label: view.title, icon: view.icon };
});
