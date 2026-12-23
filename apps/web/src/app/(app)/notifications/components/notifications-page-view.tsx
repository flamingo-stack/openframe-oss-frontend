'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { BellIcon, ClockHistoryIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { parseNotificationEntityScope } from '@/graphql/notifications/notifications-helpers';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { entityScopeLabel } from './entity-scope-label';
import { NotificationsTab, type NotificationsTabId } from './notifications-tab';
import { NOTIFICATIONS_SECTION_PAGE_SIZE } from './notifications-table-view';

const SEARCH_DEBOUNCE_MS = 300;

const NOTIFICATIONS_TABS: TabItem[] = [
  { id: 'new', label: 'New Notifications', icon: BellIcon },
  { id: 'history', label: 'Notifications History', icon: ClockHistoryIcon },
];

export function NotificationsPageView() {
  // A top-level page, so no prefix. A change to the tab, the search or the scope drops the pager's cursor in the SAME
  // URL write (one history entry on page 2+, so Back returns to the old view).
  const { params, setParam, setParams } = useApiParams(
    {
      tab: { type: 'string', default: 'new' },
      search: { type: 'string', default: '' },
      entityType: { type: 'string', default: '' },
      entityId: { type: 'string', default: '' },
      entityName: { type: 'string', default: '' },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const activeTab: NotificationsTabId = params.tab === 'history' ? 'history' : 'new';
  const pager = useCursorPager({
    pageSize: NOTIFICATIONS_SECTION_PAGE_SIZE,
    ...PAGED_LISTS.notifications,
    resetOn: JSON.stringify([activeTab, params.search, params.entityType, params.entityId]),
  });

  // A row's unread count opens the page scoped to its entity (`routes.notifications({ entity })`).
  const entity = parseNotificationEntityScope(params.entityType, params.entityId);
  const clearEntity = () => setParams({ entityType: '', entityId: '', entityName: '' });
  const scope = entity ? { label: entityScopeLabel(entity.type, params.entityName), onClear: clearEntity } : undefined;

  // One shared search across both tabs; the hook keeps typing responsive and debounces the write to the URL param.
  const { search, setSearch } = useSearchParam(params.search, value => setParam('search', value), SEARCH_DEBOUNCE_MS);

  // A tab switch clears the shared search and the pager (the resetKeys, in the same write), so each tab starts on its
  // first page. Done in the handler (a user action) so deep links like `?tab=history&search=x` still load with their
  // search intact.
  const handleTabChange = (tabId: string) => {
    setSearch('');
    setParams({ tab: tabId, search: '' });
  };

  return (
    <div className="flex w-full flex-col">
      <div className="px-[var(--spacing-system-l)]">
        <TabNavigation tabs={NOTIFICATIONS_TABS} activeTab={activeTab} urlSync={false} onTabChange={handleTabChange} />
      </div>

      {/* Keyed by the tab: a tab switch is a new visit, so the tab's list is read under a new retry key
          (`useRetryKey`), and a failure stays below the tabs. */}
      <ContentErrorBoundary key={activeTab} message="Couldn't load notifications.">
        <NotificationsTab
          tab={activeTab}
          urlSearch={params.search}
          searchValue={search}
          onSearchChange={setSearch}
          entity={entity}
          scope={scope}
          pager={pager}
        />
      </ContentErrorBoundary>
    </div>
  );
}
