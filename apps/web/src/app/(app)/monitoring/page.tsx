'use client';

import { getTabComponent } from '@flamingo-stack/openframe-frontend-core';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { AdminRoleRestrictedScreen } from '@/app/components/access/admin-role-restricted-screen';
import { AreaRestrictedScreen } from '@/app/components/access/area-restricted-screen';
import { PageGate } from '@/app/components/access/page-gate';
import { MonitoringTabNavigation, PROFILES_TAB_ID, useMonitoringTabs } from './components/tabs/monitoring-tabs';
import { POLICIES_PAGER_PARAMS } from './components/tabs/policies';
import { QUERIES_PAGER_PARAMS } from './components/tabs/queries';
import { PROFILES_RESET_PARAMS } from './profiles/profiles-table';

/** Every tab's pager keys: a tab switch drops them, so each tab starts on its first page. */
const TAB_LIST_PARAMS = [...POLICIES_PAGER_PARAMS, ...QUERIES_PAGER_PARAMS, ...PROFILES_RESET_PARAMS];

export default function Monitoring() {
  // `search` is declared here too (owned by the tabs) so we can clear it on a tab switch: each tab starts with a fresh
  // search. The switch drops every tab's cursor in the same URL write (the tab remounts, which its pager's `resetOn`
  // does not catch). `tab` has no default: a plain `/monitoring` opens the first tab the person has, Policies for most,
  // while a link that names a tab they may not see says so.
  const { params, setParams } = useApiParams(
    {
      tab: { type: 'string', default: '' },
      search: { type: 'string', default: '' },
    },
    { resetKeys: TAB_LIST_PARAMS, resetHistory: 'push' },
  );

  const { tabs, loadingProfiles, accessTo, refused, fleetDenied } = useMonitoringTabs(params.tab);
  // RBAC: a link to a tab this person may not see, and no tab left for them, is an access message: no View on Devices
  // for the profiles; Policies and Queries only for the Owner and Admins (the Fleet proxy), or no View on Monitoring.
  if (refused === PROFILES_TAB_ID) return <AreaRestrictedScreen permission="DEVICES_VIEW" />;
  if (refused || tabs.length === 0) {
    return fleetDenied ? <AdminRoleRestrictedScreen /> : <AreaRestrictedScreen permission="MONITORING_VIEW" />;
  }

  const activeTab = tabs.some(tab => tab.id === params.tab) ? params.tab : (tabs[0]?.id ?? 'policies');
  const TabComponent = getTabComponent(tabs, activeTab);

  return (
    <div className="flex w-full flex-col">
      <div className="flex w-full flex-col">
        <MonitoringTabNavigation activeTab={activeTab} onTabChange={tab => setParams({ tab, search: '' })} />
        {/* A refused tab never gets here (the message above), so nothing is drawn for one: the open tab is one the
            person has, or waits. */}
        <PageGate gate={accessTo(activeTab)} refused={null}>
          <LoadingWhen loading={activeTab === PROFILES_TAB_ID && loadingProfiles}>
            {/* oxlint-disable-next-line react/static-components -- The component is looked up in a module-level
             * registry, not declared here: it is stable for its key, and another key should remount. */}
            {TabComponent ? <TabComponent /> : null}
          </LoadingWhen>
        </PageGate>
      </div>
    </div>
  );
}
