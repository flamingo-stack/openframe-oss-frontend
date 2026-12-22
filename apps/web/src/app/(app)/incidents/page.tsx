'use client';

import { TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { notFound } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { INCIDENT_FILTER_PARAMS, IncidentsTable, NO_INCIDENT_FILTERS } from './components/incidents-table';
import { INCIDENT_TAB_VIEWS, INCIDENTS_TABS, isIncidentsTab } from './components/incidents-tabs';
import { GROUP_ONLY_FILTER_PARAMS, NO_GROUP_ONLY_FILTERS } from './groups/incident-groups-filters';
import { INCIDENT_GROUP_TAB_VIEWS, INCIDENT_GROUP_TABS } from './groups/incident-groups-tab-views';
import { IncidentGroupsTable } from './groups/incident-groups-table';
import { useIncidentGroupsGate, useIncidentsGate } from './hooks/use-incidents-gate';

export default function IncidentsPage() {
  const gate = useIncidentsGate();
  // With `incident-groups` on, a row is an incident (a problem at a customer), not one device's finding.
  // Its answer comes with the incidents gate's (one flags query) and covers it: loading while either is.
  const groupsGate = useIncidentGroupsGate();
  const grouped = groupsGate === 'on';
  // The filter params are declared here too (owned by IncidentsTable) so a tab
  // switch can clear them — each tab starts unfiltered, and a status chosen on
  // Current means nothing on Snoozed. The switch drops the table's cursor in the
  // same URL write: each tab starts on its first page.
  const { params, setParams } = useApiParams(
    {
      tab: { type: 'string', default: 'current' },
      ...INCIDENT_FILTER_PARAMS,
      ...GROUP_ONLY_FILTER_PARAMS,
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const linkedTab = isIncidentsTab(params.tab) ? params.tab : 'current';
  // Standalone Findings exists only beside the groups.
  const tab = linkedTab === 'standalone' && !grouped ? 'current' : linkedTab;
  const groupsTab = grouped && tab !== 'standalone' ? tab : null;
  const view = groupsTab ? INCIDENT_GROUP_TAB_VIEWS[groupsTab] : INCIDENT_TAB_VIEWS[tab];

  // Only a definitive "off" 404s: `notFound()` throws, and throwing while the
  // flags are merely unanswered is unrecoverable (see `use-feature-flag.ts`).
  if (gate === 'off') {
    notFound();
  }
  // While the flag is unanswered the page draws itself in a loading scope: each part its own skeleton.
  return (
    <LoadingWhen loading={groupsGate === 'loading'}>
      <div className="flex w-full flex-col">
        <div className="px-[var(--spacing-system-l)]">
          <TabNavigation
            urlSync={false}
            activeTab={tab}
            tabs={grouped ? INCIDENT_GROUP_TABS : INCIDENTS_TABS}
            onTabChange={next => setParams({ tab: next, ...NO_INCIDENT_FILTERS, ...NO_GROUP_ONLY_FILTERS })}
          />
        </div>
        {/* `resetKey`: a tab switch is a fresh start, so it clears a failure left by the tab before. */}
        <ContentErrorBoundary title={view.title} message="Couldn't load incidents." resetKey={tab}>
          {/* Keyed so a tab switch starts the tab fresh: its search box, confirm dialog and refetch counter. */}
          {groupsTab ? <IncidentGroupsTable key={tab} tab={groupsTab} /> : <IncidentsTable key={tab} tab={tab} />}
        </ContentErrorBoundary>
      </div>
    </LoadingWhen>
  );
}
