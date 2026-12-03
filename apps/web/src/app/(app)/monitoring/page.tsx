'use client';

import { getTabComponent } from '@flamingo-stack/openframe-frontend-core';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { MonitoringTabNavigation, useMonitoringTabs } from './components/tabs/monitoring-tabs';
import { POLICIES_PAGER_PARAMS } from './components/tabs/policies';
import { QUERIES_PAGER_PARAMS } from './components/tabs/queries';

/** Both tabs' pager keys: a tab switch drops them, so each tab starts on its first page. */
const TAB_PAGER_PARAMS = [...POLICIES_PAGER_PARAMS, ...QUERIES_PAGER_PARAMS];

export default function Monitoring() {
  // `search` is declared here too (owned by the tabs) so we can clear it on a tab switch: each tab starts with a fresh
  // search. The switch drops both tabs' cursors in the same URL write (the tab remounts, which its pager's `resetOn`
  // does not catch).
  const { params, setParams } = useApiParams(
    {
      tab: { type: 'string', default: 'policies' },
      search: { type: 'string', default: '' },
    },
    { resetKeys: TAB_PAGER_PARAMS, resetHistory: 'push' },
  );

  const { tabs, loadingProfiles } = useMonitoringTabs();
  if (params.tab === 'profiles' && loadingProfiles) return null;

  const activeTab = tabs.some(tab => tab.id === params.tab) ? params.tab : 'policies';
  const TabComponent = getTabComponent(tabs, activeTab);

  return (
    <div className="flex w-full flex-col">
      <div className="flex w-full flex-col">
        <MonitoringTabNavigation activeTab={activeTab} onTabChange={tab => setParams({ tab, search: '' })} />
        {TabComponent ? <TabComponent /> : null}
      </div>
    </div>
  );
}
