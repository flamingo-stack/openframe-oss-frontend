'use client';

import { getTabComponent } from '@flamingo-stack/openframe-frontend-core';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { CUSTOMERS_TABS, CustomersTabNavigation } from './components/customers-tabs';

export default function Organizations() {
  // `search` is declared here too (owned by CustomersTable) so we can clear it on a tab switch: each tab starts with a
  // fresh search. The switch drops the table's cursor in the same URL write: each tab starts on its first page (the
  // table remounts, which its pager's `resetOn` does not catch).
  const { params, setParams } = useApiParams(
    {
      tab: { type: 'string', default: 'active' },
      search: { type: 'string', default: '' },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );

  const TabComponent = getTabComponent(CUSTOMERS_TABS, params.tab);

  return (
    <div className="flex w-full flex-col">
      <div className="flex w-full flex-col">
        <CustomersTabNavigation activeTab={params.tab} onTabChange={tab => setParams({ tab, search: '' })} />
        {/* Keyed by the tab: a tab switch is a fresh start, so it clears a failure left by the tab
            before, and the tab's list is read under a new retry key (`useRetryKey`). */}
        <TableLayoutScope>
          <ContentErrorBoundary key={params.tab} title="Customers" message="Couldn't load customers.">
            {/* oxlint-disable-next-line react/static-components -- The component is looked up in a module-level
             * registry, not declared here: it is stable for its key, and another key should remount. */}
            {TabComponent ? <TabComponent /> : null}
          </ContentErrorBoundary>
        </TableLayoutScope>
      </div>
    </div>
  );
}
