'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { PlusCircleIcon, UserPlusIcon, UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { DataTable, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { usePermissionRequirement, useRolesGate } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { type EmployeesTab, routes, TAB_IDS } from '@/lib/routes';
import { AddUsersModal } from '../add-users-modal';
import { DefaultAccessCard } from '../employees/default-access-card';
import { type EmployeeSelections, NO_EMPLOYEE_SELECTIONS } from '../employees/employee-filters';
import { INVITATIONS_PAGE_SIZE, USERS_PAGE_SIZE } from '../employees/employees-columns';
import { EMPLOYEES_TITLE } from '../employees/employees-title';
import { InvitationsListTable } from '../employees/invitations-list-table';
import { InviteUsersModal } from '../employees/invite-users-modal';
import { UsersListTable } from '../employees/users-list-table';

const EMPLOYEES_TAB_VIEWS = {
  users: { label: 'Users', icon: UsersIcon, search: 'Search for Users' },
  invitations: { label: 'Invitations', icon: UserPlusIcon, search: 'Search for Invitations' },
} satisfies Record<EmployeesTab, object>;

const EMPLOYEES_TABS: TabItem[] = TAB_IDS.employees.map(id => ({
  id,
  label: EMPLOYEES_TAB_VIEWS[id].label,
  icon: EMPLOYEES_TAB_VIEWS[id].icon,
}));

function isEmployeesTab(value: string): value is EmployeesTab {
  return TAB_IDS.employees.some(tab => tab === value);
}

/**
 * Settings → Employees: users and open invitations, one tab each, both searched,
 * narrowed and paged on the server. The search is shared by the tabs; the funnels
 * belong to the open tab and a switch clears them.
 *
 * Both tabs page with First · Prev · Next, the cursor in the URL (`cursor`, `page`; a
 * top-level page, so no prefix). Any change to the params here (the tab, the search,
 * a funnel) drops the cursor in the SAME URL write: one history entry on page 2+, so
 * Back returns to the old view. One pager over those keys, set for the open tab (its
 * page size, its list's API): a tab switch drops the cursor, so neither tab ever reads
 * the other's.
 */
export function CompanyAndUsersTab() {
  const handleBack = useSafeBack(routes.settings.root());
  const [isAddOpen, setIsAddOpen] = useState(false);
  // Inviting needs Users and roles Manage (RBAC): without it, Add Users is drawn disabled with the reason.
  const manage = usePermissionRequirement('USERS_AND_ROLES_MANAGE');
  // Invitations carry a role and customers, and new people have a default, only where roles are drawn.
  const rolesGate = useRolesGate();

  const { params, setParam, setParams } = useApiParams(
    {
      tab: { type: 'string', default: 'users' },
      search: { type: 'string', default: '' },
      roles: { type: 'array', default: [] },
      status: { type: 'array', default: [] },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const tab: EmployeesTab = isEmployeesTab(params.tab) ? params.tab : 'users';
  const resetOn = JSON.stringify(params);
  const pager = useCursorPager(
    tab === 'users'
      ? { pageSize: USERS_PAGE_SIZE, ...PAGED_LISTS.users, resetOn }
      : { pageSize: INVITATIONS_PAGE_SIZE, ...PAGED_LISTS.invitations, resetOn },
  );
  // Local search keeps typing responsive; the shared hook debounces it to the
  // URL param and guards the back/forward sync-down against clobbering typing.
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(params.search, value =>
    setParam('search', value),
  );

  // Memoized for their identity, not for speed: `useDeferredQuery` tells a
  // pending refetch by comparing references.
  const selections = useMemo<EmployeeSelections>(
    () => ({ roles: params.roles, status: params.status }),
    [params.roles, params.status],
  );
  // The tab is deferred with the funnels, so a switch keeps the old table on
  // screen (dimmed) until the new one answers, and never queries one tab with
  // the other's funnels. The query reads the URL's search, not the box's
  // debounced value: the URL write that carries a new search drops the cursor in
  // the same navigation, so the two never meet in one request. The page is
  // deferred with the rest, so a page move keeps the current rows on screen.
  const view = useMemo(() => ({ tab, selections }), [tab, selections]);
  const {
    deferredFilters: shownView,
    deferredSearch,
    deferredPage,
    isPending,
  } = useDeferredQuery(view, params.search, pager.variables);

  const setSelections = (next: EmployeeSelections) => setParams({ roles: next.roles, status: next.status });

  const actions = [
    {
      label: 'Add Users',
      icon: <PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />,
      onClick: () => setIsAddOpen(true),
      variant: 'outline' as const,
      // Which dialog it opens is not known until the roles gate answers.
      disabled: rolesGate === 'loading',
      requires: manage,
    },
  ];

  const inviteDialog = {
    isOpen: isAddOpen,
    onClose: () => setIsAddOpen(false),
    // The new invitations land on their tab, unfiltered, so none hides behind a funnel.
    onInvited: () => setParams({ tab: 'invitations', ...NO_EMPLOYEE_SELECTIONS }),
  };

  return (
    <PageLayout
      title={EMPLOYEES_TITLE}
      actions={actions}
      actionsVariant="icon-buttons"
      backButton={{ label: 'Back', onClick: handleBack }}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <TabNavigation
        urlSync={false}
        activeTab={tab}
        tabs={EMPLOYEES_TABS}
        onTabChange={next => setParams({ tab: next, ...NO_EMPLOYEE_SELECTIONS })}
      />
      {rolesGate === 'on' && <DefaultAccessCard />}
      <DataTable.Frame>
        <SearchToolbar placeholder={EMPLOYEES_TAB_VIEWS[tab].search} value={searchInput} onChange={setSearchInput} />
        {/* Keyed by the tab: Users and Invitations are two lists, so going back to one is a new visit, read under a
            new retry key (`useRetryKey`). */}
        <ContentErrorBoundary
          key={shownView.tab}
          label={EMPLOYEES_TAB_VIEWS[shownView.tab].label}
          message={`Couldn't load ${EMPLOYEES_TAB_VIEWS[shownView.tab].label.toLowerCase()}.`}
          resetKey={`${shownView.tab}:${deferredSearch}`}
        >
          {shownView.tab === 'users' ? (
            <UsersListTable
              search={deferredSearch}
              backendSelections={shownView.selections}
              selections={selections}
              onSelectionsChange={setSelections}
              isPending={isPending}
              pager={pager}
              pageVariables={deferredPage}
            />
          ) : (
            <InvitationsListTable
              search={deferredSearch}
              backendSelections={shownView.selections}
              selections={selections}
              onSelectionsChange={setSelections}
              isPending={isPending}
              pager={pager}
              pageVariables={deferredPage}
            />
          )}
        </ContentErrorBoundary>
      </DataTable.Frame>
      {rolesGate === 'on' && <InviteUsersModal {...inviteDialog} />}
      {rolesGate === 'off' && <AddUsersModal {...inviteDialog} />}
    </PageLayout>
  );
}
