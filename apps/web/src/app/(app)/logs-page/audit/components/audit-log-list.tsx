'use client';

import {
  DataTable,
  type DataTableFilters,
  type FilterGroup,
  FilterModal,
  LoadingWhen,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { forwardRef, type ReactNode, useImperativeHandle, useState } from 'react';
import type { auditRow_event$key } from '@/__generated__/auditRow_event.graphql';
import { ContentErrorBoundary } from '@/app/components/shared';
import { NO_CUSTOMER } from '@/lib/customer-params';
import {
  AUDIT_COLUMN_TITLES,
  AUDIT_SEARCH_PLACEHOLDER,
  auditChips,
  type AuditFilterColumn,
  auditPickerBounds,
  hasAuditNarrowing,
  listsChainStartersOnly,
  noCustomerLabel,
} from '../lib/audit-filters';
import { auditListColumns, type AuditListPlace } from '../lib/audit-place';
import { type AuditRowLabels, NO_ROW_LABELS, rememberRowLabels } from '../lib/audit-row';
import { AUDIT_FILTER_SEARCH, type AuditColumnFilter } from './audit-log-columns';
import { AuditLogTable } from './audit-log-table';
import { AuditLogToolbar } from './audit-log-toolbar';
import { AuditTimeSelect } from './audit-time-select';
import { useAuditLogFacets } from './use-audit-log-facets';
import { useAuditLogQuery } from './use-audit-log-query';

/** Shown above the table while only the events that started a chain are listed (`topLevelOnly`). */
export const CHAIN_STARTERS_HINT =
  'Only the event that started a chain is listed; its child events are under it, on the event page.';

export const AUDIT_LOAD_ERROR_MESSAGE = "Couldn't load the audit log.";

/** What the rows read so far tell the toolbar: the names of the ticks they carry, and the tenant's own name. */
interface AuditKnownNames {
  labels: AuditRowLabels;
  tenantName: string | null;
}

export interface AuditLogListRef {
  /** Read the newest events: the first page, the Time preset's window counted from now. */
  refresh: () => void;
}

interface AuditLogListProps {
  /** The page's gate is not answered yet: the list draws its loading form and reads nothing. */
  scoped?: boolean;
  /**
   * The page of one thing the list is on (a device's Activity, a recording's section): its fixed filter, its funnels,
   * its toolbar or none. Absent on Logs › Audit log, the whole log.
   */
  place?: AuditListPlace;
  /** Above the list, and left out with it (`AuditListPlace.hideWhenEmpty`): a place's heading and its line. */
  header?: ReactNode;
  className?: string;
}

/**
 * The Audit log tab (Logs page): the search with its chips and the Time filter above a grid table of events, one page
 * of 20 at a time, each row opening its event page. Its URL keys carry the `audit` prefix (`useAuditLogQuery`). The
 * funnels read their options only when opened (`useAuditLogFacets`): loading the list asks for no counts.
 *
 * The same list on the page of one thing (`place`): every read carries the place's filter, child events are listed
 * with the rest, the table takes its own height and has no gear, and the place picks its funnels and its toolbar.
 */
export const AuditLogList = forwardRef<AuditLogListRef, AuditLogListProps>(function AuditLogListImpl(
  { scoped: scopedProp = false, place, header, className },
  ref,
) {
  const state = useAuditLogQuery(place);
  const { selections, time, customRange, search } = state;
  const scoped = useLoadingScope() || scopedProp;
  const columns = auditListColumns(place);
  const toolbar = place?.toolbar ?? true;
  // The first page read was empty with nothing narrowing it: a place that asks for it leaves the list out. The table
  // stays mounted (hidden), so a tick or a new read can bring it back.
  const [empty, setEmpty] = useState(false);

  const [known, setKnown] = useState<AuditKnownNames>({ labels: NO_ROW_LABELS, tenantName: null });
  const learn = (nodes: readonly auditRow_event$key[], tenantName: string | null, firstPageEmpty: boolean) => {
    setEmpty(firstPageEmpty);
    setKnown(previous => {
      const labels = rememberRowLabels(previous.labels, nodes);
      return labels === previous.labels && tenantName === previous.tenantName ? previous : { labels, tenantName };
    });
  };

  const facets = useAuditLogFacets(state.filter, search);
  // A tick's name: the funnel's answers, else the rows on screen, else the value itself.
  const labelOf = (column: 'action' | 'target' | 'customer', value: string): string =>
    facets.seenLabel(column, value) ??
    known.labels[column][value] ??
    (column === 'customer' && value === NO_CUSTOMER ? noCustomerLabel(known.tenantName) : value);

  const funnel = (column: AuditFilterColumn): AuditColumnFilter => ({
    options: facets.options(column, selections[column], { tenantName: known.tenantName, labelOf }),
    loading: facets.loading(column),
    onOpenChange: (open: boolean) => {
      if (open) facets.open(column);
    },
  });
  // The funnels of the columns shown (a place shows some).
  const filters = Object.fromEntries(columns.map(column => [column, funnel(column)])) as Partial<
    Record<AuditFilterColumn, AuditColumnFilter>
  >;

  // The narrow layout's filter sheet: the same funnels, read on opening. It opens them all in one pass, and their lists
  // come in one request.
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterGroups: FilterGroup[] = columns.map(column => {
    const groupSearch = AUDIT_FILTER_SEARCH[column];
    const { options, loading, onOpenChange } = funnel(column);
    return {
      id: column,
      title: AUDIT_COLUMN_TITLES[column],
      options: options.map(({ id, label, count }) => ({ id, label, count })),
      loadOnOpen: true,
      loading,
      onOpenChange,
      ...(groupSearch && { search: groupSearch }),
    };
  });
  const applySheet = (next: DataTableFilters) =>
    state.changeSelections(
      Object.fromEntries(columns.map(column => [column, next[column] ?? []])) as Record<AuditFilterColumn, string[]>,
    );

  useImperativeHandle(ref, () => ({
    refresh: () => {
      if (!scoped) state.refresh();
    },
  }));

  return (
    // The search and filters pin with the column header under them while the page scrolls.
    <DataTable.Frame
      className={cn(
        place?.hideWhenEmpty && empty ? 'hidden' : 'flex',
        'flex-col gap-[var(--spacing-system-m)]',
        className,
      )}
    >
      {header}
      {toolbar && (
        <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-m)] py-[var(--spacing-system-m)]">
          <AuditLogToolbar
            chips={auditChips(selections, time, customRange, labelOf)}
            searchInput={state.searchInput}
            onSearchChange={state.setSearchInput}
            onChipRemove={state.removeChip}
            onClearAll={state.clearAll}
            canClear={hasAuditNarrowing(selections, search, time, customRange) || state.searchInput !== ''}
            onOpenFilters={() => setSheetOpen(true)}
            placeholder={place?.searchPlaceholder ?? AUDIT_SEARCH_PLACEHOLDER}
            timeFilter={
              <AuditTimeSelect
                time={time}
                onTimeChange={state.changeTime}
                customRange={customRange}
                onCustomRangeChange={state.changeCustomRange}
                pickerBounds={auditPickerBounds(state.anchorAt)}
              />
            }
            disabled={scoped}
          />
        </DataTable.Frame.Toolbar>
      )}
      {/* A place lists every event of its thing, child events too: there is no chain-starters-only view to explain. */}
      {!place && listsChainStartersOnly(selections, search) && (
        <p className="text-ods-text-secondary text-h6">{CHAIN_STARTERS_HINT}</p>
      )}
      {/* Around the table only: after a failed read (a WAF 502 on some search strings among them) the search and the
          filters stay usable, and a different query, Refresh or Retry reads again. */}
      <ContentErrorBoundary
        label="AuditLogList"
        resetKey={JSON.stringify(state.query)}
        message={AUDIT_LOAD_ERROR_MESSAGE}
      >
        <LoadingWhen loading={scopedProp}>
          <AuditLogTable
            scoped={scoped}
            query={state.query}
            isPending={state.isPending}
            pager={state.pager}
            filters={filters}
            selections={selections}
            onSelectionsChange={state.changeSelections}
            onClearAll={state.clearAll}
            onRead={learn}
            place={place}
          />
        </LoadingWhen>
      </ContentErrorBoundary>
      <FilterModal
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filterGroups={filterGroups}
        onFilterChange={applySheet}
        currentFilters={{ ...selections }}
      />
    </DataTable.Frame>
  );
});
