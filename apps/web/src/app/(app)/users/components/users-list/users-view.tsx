'use client';

import { Filter02Icon, PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  LoadingWhen,
  type PageActionButton,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { EMBEDDED_PAGE_OFFSET } from '@/app/components/shared';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { usePermissionGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { useClientIdentityGate } from '../../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { PossibleDuplicates } from '../possible-duplicates/possible-duplicates';
import { ADD_CONTACT_TITLE } from './add-contact-form';
import { AddContactModal } from './add-contact-modal';
import { DirectoryUsersTable } from './directory-users-table';
import { LEFT_OUT_STATUS, pickStatuses, type ProfileListQuery, toProfileQuery } from './profiles-filter';
import { ProfilesTable } from './user-profiles-table';
import { USERS_PAGE_SIZE } from './users-columns';
import { toFilter, type UserSelections } from './users-filter';

/**
 * What the list sends for the funnels: Tenant Management's `directoryUsers` narrowing, or, with `client-identity` on,
 * the profiles list's (`profiles` or, for Left out, `leftOutAccounts`).
 */
type UsersListFilter =
  { profiles: false; filter: ReturnType<typeof toFilter> } | { profiles: true; query: ProfileListQuery | null };

interface UsersViewProps {
  /** A customer's Users tab (Figma 733:98943): only the people its rules claim. Absent on `/users`. */
  organizationId?: string;
  /** Rendered inside another page's tab: the title's top gap is cancelled (`EMBEDDED_PAGE_OFFSET`). */
  embedded?: boolean;
  /** The flag has not answered yet: the frame draws, the rows do not fetch. */
  loading?: boolean;
}

/**
 * The view's URL prefix where it is drawn. On `/users` the view owns the query string: no prefix. In a customer's
 * Users tab it shares the page's query string with the other tabs, and the customer page keeps every key when the tab
 * changes, so an unprefixed cursor would reach the Groups tab's table: its search, funnels and pager sit under
 * `users…` (`usersSearch`, `usersCustomer`, `usersStatus`, `usersLicense`, `usersCursor`, `usersPage`,
 * `usersRefresh`).
 */
function usersParamPrefix(organizationId: string | undefined): string | undefined {
  return organizationId ? 'users' : undefined;
}

/**
 * `/users` (Figma 733:99047): every user of every connected tenant, unattributed ones included, one row per person,
 * one page at a time with First · Prev · Next. With a customer it is that customer's Users tab. Owns the URL state
 * (search, the funnels and the pager) and the sticky toolbar; the rows suspend below it.
 *
 * A change to the search or a funnel drops the cursor in the SAME URL write (one history entry on page 2+, so Back
 * returns to the old view). The box keeps the typed search locally; the query reads the URL's, so a search and a cursor
 * from another narrowing never meet in one request.
 */
export function UsersView({ organizationId, embedded = false, loading: flagLoading = false }: UsersViewProps) {
  const paramPrefix = usersParamPrefix(organizationId);
  // With `client-identity` on the same URL state reads profiles; until the flag answers, the frame draws and nothing is
  // sent, as for the page's own flag.
  const identity = useClientIdentityGate();
  const profiles = identity === 'on';
  const { params, setParam, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      customer: { type: 'array', default: [] },
      status: { type: 'array', default: [] },
      license: { type: 'array', default: [] },
    },
    { prefix: paramPrefix, resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  // RBAC: people are the Customers area's, but the Left out accounts and the possible duplicates are read with Cloud
  // tenants View. Without it neither is offered, and a link that ticks Left out opens the people; while it is read such
  // a link waits, so it does not show the people first.
  const tenants = usePermissionGate('CLOUD_TENANTS_VIEW');
  const awaitsLeftOut = tenants === 'loading' && params.status.includes(LEFT_OUT_STATUS);
  const loading = flagLoading || identity === 'loading' || awaitsLeftOut;
  // The safety net for a cursor issued under other filters: the URL's narrowing. Not the customer: it is the page's.
  const pager = useCursorPager({
    prefix: paramPrefix,
    pageSize: USERS_PAGE_SIZE,
    // `profiles` and `leftOutAccounts` page as `directoryUsers` does: forward only.
    ...(profiles ? PAGED_LISTS.profiles : PAGED_LISTS.directoryUsers),
    resetOn: JSON.stringify(params),
  });
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(
    params.search,
    value => setParam('search', value),
    300,
  );
  const [isEmpty, setIsEmpty] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // A person is a Cloud tenants record, on a customer's Users tab too (RBAC): without its Manage, Add Contact is drawn
  // disabled with the reason.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');

  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const selections = useMemo<UserSelections>(
    () => ({
      customer: params.customer,
      status: tenants === 'denied' ? params.status.filter(status => status !== LEFT_OUT_STATUS) : params.status,
      license: params.license,
    }),
    [params.customer, params.status, params.license, tenants],
  );
  const filter = useMemo<UsersListFilter>(
    () => (profiles ? { profiles, query: toProfileQuery(selections) } : { profiles, filter: toFilter(selections) }),
    [selections, profiles],
  );
  // On the profiles list Deprovisioned and Left out each stand alone in the Status funnel (`pickStatuses`).
  const onSelectionsChange = (next: UserSelections) =>
    setParams(profiles ? { ...next, status: pickStatuses(params.status, next.status) } : next);
  // The funnels, the search and the page are deferred together, so `isPending` covers all three.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    filter,
    params.search,
    pager.variables,
  );

  // A customer with no users shows the placeholder alone under its tabs (Figma 882:74121); its button adds the contact.
  const showTitle = !(embedded && isEmpty);
  // Add Contact (CONTRACT.md 0.12 §1, `createContact`): people are the profiles list's, so only with it.
  const addContact = profiles ? () => setAddingContact(true) : undefined;
  const actions: PageActionButton[] = addContact
    ? [
        {
          label: ADD_CONTACT_TITLE,
          variant: 'outline',
          icon: <PlusCircleIcon size={24} className="text-ods-text-secondary" />,
          onClick: addContact,
          requires: manage,
        },
      ]
    : [];

  return (
    // No page padding here: it lives in the page shell (or the customer page), around the error boundary.
    <PageLayout
      title={showTitle ? 'Users' : undefined}
      className={embedded && showTitle ? EMBEDDED_PAGE_OFFSET : undefined}
      actions={showTitle ? actions : undefined}
    >
      {/* A customer's possible duplicates (CONTRACT.md 0.12 §1): listed per customer, so only on its Users tab. */}
      {profiles && organizationId && !isEmpty && tenants === 'allowed' && (
        <PossibleDuplicates organizationId={organizationId} />
      )}
      <div className="flex flex-col" style={containerStyle}>
        {!isEmpty && (
          <SearchToolbar
            toolbarRef={toolbarRef}
            placeholder="Search for Users"
            value={searchInput}
            onChange={setSearchInput}
            disabled={loading}
            actions={
              <Button
                variant="outline"
                size="icon"
                className="content-md:hidden"
                onClick={() => setFiltersOpen(true)}
                disabled={loading}
                aria-label="Open filters"
                leftIcon={<Filter02Icon className="text-ods-text-primary" />}
              />
            }
          />
        )}
        {/* The rows before they answer, the same for a query in flight and for the flag's own window. */}
        <LoadingWhen loading={loading}>
          {deferredFilters.profiles ? (
            <ProfilesTable
              organizationId={organizationId}
              query={deferredFilters.query}
              debouncedSearch={deferredSearch}
              selections={selections}
              onSelectionsChange={onSelectionsChange}
              isPending={isPending}
              onEmptyChange={setIsEmpty}
              stickyHeaderOffset={stickyHeaderOffset}
              filtersWindow={{ open: filtersOpen, onClose: () => setFiltersOpen(false) }}
              position={{ pager, pageVariables: deferredPage, paramPrefix }}
              onAddContact={addContact}
            />
          ) : (
            <DirectoryUsersTable
              organizationId={organizationId}
              backendFilters={deferredFilters.filter}
              debouncedSearch={deferredSearch}
              selections={selections}
              onSelectionsChange={onSelectionsChange}
              isPending={isPending}
              onEmptyChange={setIsEmpty}
              stickyHeaderOffset={stickyHeaderOffset}
              filtersWindow={{ open: filtersOpen, onClose: () => setFiltersOpen(false) }}
              position={{ pager, pageVariables: deferredPage, paramPrefix }}
            />
          )}
        </LoadingWhen>
      </div>
      {addingContact && <AddContactModal organizationId={organizationId} onClose={() => setAddingContact(false)} />}
    </PageLayout>
  );
}
