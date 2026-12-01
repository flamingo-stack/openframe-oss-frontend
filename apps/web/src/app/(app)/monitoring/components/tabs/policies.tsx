'use client';

import {
  computePolicySummary,
  getPolicyTableStatus,
  PoliciesTable,
  type PolicyTableRow,
  PolicySummaryCards,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { PlusCircleIcon, SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  AutoRefreshControl,
  DataTable,
  Input,
  LoadingWhen,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, prefixedParamName, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { oneLineEmptyState, SectionLoadError } from '@/app/components/shared';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useClientPager } from '@/app/hooks/use-client-pager';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { ConfirmDeleteMonitoringModal } from '../../components/confirm-delete-monitoring-modal';
import { usePolicies } from '../../hooks/use-policies';
import type { Policy } from '../../types/policies.types';
import { POLICIES_TABLE_SETTINGS } from '../monitoring-table-settings';
import { PoliciesEmptyState } from '../policies-empty-state';

const PAGE_SIZE = 20;

/**
 * The tab's pager keys (`policiesCursor`, `policiesPage`, `policiesDir`), beside its refresh key: the Queries tab
 * shares the page's URL. The page's tab switch clears them (`POLICIES_PAGER_PARAMS`).
 */
const PAGER_PREFIX = 'policies';
export const POLICIES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));

// Temporarily hidden along with the Platform column. Restore to re-enable.
// An empty platform string means the policy applies to every OS, so we render
// the full set of OS icons rather than a plain-text "All" label.
// const ALL_PLATFORMS = ['windows', 'darwin', 'linux'];

// function parsePlatforms(platform: string | undefined): string[] {
//   if (!platform) return [];
//   return platform
//     .split(',')
//     .map(p => p.trim())
//     .filter(Boolean);
// }

// One literal for both the strip above the table and the table's own empty
// slot — they say the same thing and must not drift apart.
const LOAD_ERROR_MESSAGE = "Couldn't load policies.";

export function Policies() {
  const router = useRouter();

  // A search drops the tab's cursor in the same URL write (one history entry on page 2+, so Back returns to it).
  const { params, setParams } = useApiParams(
    { search: { type: 'string', default: '' } },
    { resetKeys: POLICIES_PAGER_PARAMS, resetHistory: 'push' },
  );

  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // Which table the page draws (`data-table-grid`). Until the flag answers the table is in a loading scope.
  const tableGate = useTableGridGate();

  // Local search keeps typing responsive; the shared hook debounces the write to
  // the URL param so we don't navigate the router (and re-filter) on every keystroke.
  const { search, setSearch } = useSearchParam(params.search, value => setParams({ search: value }), 300);
  // The rows are narrowed by the URL's search, not the box's debounced value: the write that carries a new search
  // drops the cursor, so the narrowed list and the page it shows change in one navigation.
  const term = params.search.trim();

  const { policies, isLoading, isOffline, hasData, canClaimEmpty, error, refetch, deletePolicy } = usePolicies();
  // The list is read whole: a tick reads it again silently, under the tab's own key (`policiesRefresh`) beside the
  // Queries tab's.
  const { control: refresh } = useAutoRefresh({ prefix: PAGER_PREFIX, refetch: () => refetch() });
  const summary = useMemo(() => computePolicySummary(policies), [policies]);

  // `canClaimEmpty` is the shared precondition (see `lib/query-state.ts`): data
  // arrived and nothing is obscuring it. Without it a failed or offline load —
  // both of which leave the list at length zero — renders "no policies yet"
  // underneath the error strip.
  const showEmptyState = canClaimEmpty && !term && policies.length === 0;
  const [policyToDelete, setPolicyToDelete] = useState<Policy | null>(null);

  const filteredPolicies = useMemo(() => {
    if (!term) return policies;

    const searchLower = term.toLowerCase();
    return policies.filter(
      policy =>
        policy.name.toLowerCase().includes(searchLower) || policy.description.toLowerCase().includes(searchLower),
    );
  }, [policies, term]);

  // First · Prev · Next over the list in hand, the page's offset in the URL. Until the list has answered (or after it
  // failed) there is nothing to page: the cursor is kept, so a reload or Retry lands on the same page.
  const { pageRows, pager } = useClientPager(canClaimEmpty ? filteredPolicies : undefined, {
    prefix: PAGER_PREFIX,
    pageSize: PAGE_SIZE,
    resetOn: params.search,
  });

  const rowActions = useCallback(
    (policy: Policy) => [
      {
        label: 'Policy Details',
        onClick: () => router.push(routes.monitoring.policy(policy.id)),
      },
      {
        label: 'Delete Policy',
        onClick: () => setPolicyToDelete(policy),
      },
    ],
    [router],
  );

  // Map the fleet-wide Policy model into the shared table's normalized view-model.
  const rows = useMemo<PolicyTableRow[]>(
    () =>
      pageRows.map(policy => ({
        id: String(policy.id),
        name: policy.name,
        description: policy.description,
        critical: policy.critical,
        severityLabel: policy.critical ? 'Critical' : 'Low',
        status: getPolicyTableStatus(policy),
        // Temporarily hidden along with the Platform column. Restore to re-enable.
        // platforms: parsePlatforms(policy.platform),
        actions: rowActions(policy),
        href: routes.monitoring.policy(policy.id),
      })),
    [pageRows, rowActions],
  );

  const handleAddPolicy = useCallback(() => {
    router.push(routes.monitoring.policyNew);
  }, [router]);

  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_POLICY);
  const actions = useMemo(
    () => [
      {
        label: 'Add Policy',
        variant: (showEmptyState ? 'accent' : 'outline') as 'accent' | 'outline',
        icon: (
          <PlusCircleIcon
            size={24}
            className={showEmptyState ? 'text-ods-text-on-accent' : 'text-ods-text-secondary'}
          />
        ),
        onClick: handleAddPolicy,
        iconAction: generateWithAi,
      },
    ],
    [handleAddPolicy, showEmptyState, generateWithAi],
  );

  return (
    <PageLayout
      title="Policies"
      actions={actions}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {(error || isOffline) && <SectionLoadError {...loadErrorProps(isOffline, LOAD_ERROR_MESSAGE, () => refetch())} />}
      {/* Summary Stats. `hasData` decides the VALUES, never whether the cards render: with no
          data there is nothing to skeleton towards (the strip above already says the load
          failed), and "Total Policies 0 / Failed 0" is an all-clear a compliance console has
          not earned. */}
      <PolicySummaryCards summary={summary} isLoading={isLoading} hasData={hasData} />

      {showEmptyState ? (
        <PoliciesEmptyState />
      ) : (
        <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
          {/* Sticky Search Bar */}
          <div
            ref={toolbarRef}
            className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
          >
            <Input
              userValue
              placeholder="Search for Policies"
              value={search}
              onChange={e => setSearch(e.target.value)}
              startAdornment={<SearchIcon />}
            />
          </div>

          {/* Table */}
          {/* Platform column temporarily hidden from users — omit `showPlatform` to restore. */}
          <LoadingWhen loading={tableGate === 'loading'}>
            <PoliciesTable
              rows={rows}
              isLoading={isLoading}
              rowAsLink
              stickyHeader
              stickyHeaderOffset={stickyHeaderOffset}
              rightSlot={<DataTable.RowCount loading={isLoading} />}
              // The page's range and First · Prev · Next, the auto-refresh picker at the row's end. A failed read has
              // no page to show: the row keeps the picker alone, under the error strip.
              metaRow={{ pager: error || isOffline ? undefined : pager, actions: <AutoRefreshControl {...refresh} /> }}
              // The range counts the whole narrowed list ("21–40 of 57 results"), not the page.
              totalCount={filteredPolicies.length}
              skeletonRows={PAGE_SIZE}
              // The grid table is the page's main content: it takes the height the page leaves and scrolls inside
              // itself. A cards table reads neither the height nor the settings.
              layout={tableLayoutFor(tableGate)}
              tableMaxHeight="fill"
              tableSettings={POLICIES_TABLE_SETTINGS}
              // The table has its own emptiness claim, and zero rows after a failed
              // or offline load would print "No policies found." under the strip
              // above. Same rule, one component down.
              emptyState={oneLineEmptyState(
                canClaimEmpty
                  ? term
                    ? `No policies found matching "${term}". Try adjusting your search.`
                    : 'No policies found.'
                  : loadErrorProps(isOffline, LOAD_ERROR_MESSAGE).message,
              )}
            />
          </LoadingWhen>
        </div>
      )}
      <ConfirmDeleteMonitoringModal
        open={!!policyToDelete}
        onOpenChange={open => {
          if (!open) setPolicyToDelete(null);
        }}
        itemName={policyToDelete?.name ?? ''}
        itemType="policy"
        onConfirm={() => {
          if (policyToDelete) {
            deletePolicy(policyToDelete.id, {
              onSuccess: () => setPolicyToDelete(null),
            });
          }
        }}
      />
    </PageLayout>
  );
}
