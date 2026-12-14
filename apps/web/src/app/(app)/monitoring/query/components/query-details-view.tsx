'use client';

import {
  type ActionsMenuGroup,
  LoadError,
  NotFoundError,
  type PageActionButton,
  PageLayout,
  QueryReportTable,
  TabNavigation,
} from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  CheckCircleIcon,
  MonitorIcon,
  PenEditIcon,
  TrashIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, type TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { DETAIL_CELL_GAP_CLASS } from '@/app/components/shared/detail-cell';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { InfoCell } from '@/app/components/shared/info-cell';
import { LoadingParagraph } from '@/app/components/shared/loading-paragraph';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { type QueryDetailTab, routes, TAB_IDS } from '@/lib/routes';
import { useTrackOpenView } from '../../../mingo/context/use-track-open-view';
import { ScriptEditor } from '../../../scripts/shared/components/script-editor';
import { ConfirmDeleteMonitoringModal } from '../../components/confirm-delete-monitoring-modal';
import { TestQuerySection } from '../../components/test-query-section';
import { useQueries } from '../../hooks/use-queries';
import { usePolicyDevices } from '../../policy/hooks/use-policy-devices';
import { useQueryDetails } from '../hooks/use-query-details';
import { useQueryReport } from '../hooks/use-query-report';
import { QueryDevicesTable } from './query-devices-table';

const [RESULTS_TAB, DEVICES_TAB] = TAB_IDS.queryDetails;

/**
 * How many lines a query's description typically runs to while it is read: one sentence, which wraps to two lines on
 * a phone and fits one line from `content-md` up.
 */
const QUERY_DESCRIPTION_SKELETON_LINES = { base: 2, md: 1 } as const;

const QUERY_TABS: TabItem[] = [
  { id: RESULTS_TAB, label: 'Query Results', icon: CheckCircleIcon },
  { id: DEVICES_TAB, label: 'Assigned Devices', icon: MonitorIcon },
];
const DEFAULT_QUERY_TAB: QueryDetailTab = RESULTS_TAB;

/** The page's frame, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

const QUERIES_LIST = routes.monitoring.root({ tab: 'queries' });

/**
 * The page when its query could not be read or is not there: the error under the page's title, so the header keeps
 * its section and crumb (CU-17tkuw6egnj).
 */
function QueryLoadFailure({ error }: { error: string | null }) {
  return (
    <PageLoadFailure title="Query" listHref={QUERIES_LIST} className={PAGE_CLASS}>
      {error ? <LoadError message={`Error loading query: ${error}`} /> : <NotFoundError message="Query not found" />}
    </PageLoadFailure>
  );
}

function isQueryDetailTab(value: string): value is QueryDetailTab {
  return TAB_IDS.queryDetails.some(tab => tab === value);
}

function formatInterval(seconds: number): string {
  if (seconds === 0) return 'Manual';
  if (seconds < 60) return `Every ${seconds}s`;
  if (seconds < 3600) return `Every ${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `Every ${Math.floor(seconds / 3600)}h`;
  return `Every ${Math.floor(seconds / 86400)}d`;
}

interface QueryDetailsViewProps {
  queryId: string;
}

export function QueryDetailsView({ queryId }: QueryDetailsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const numericId = parseInt(queryId, 10);
  const isValidId = !isNaN(numericId);

  const { queryDetails, isLoading, error } = useQueryDetails(isValidId ? numericId : null);
  const { rows, isLoading: isReportLoading } = useQueryReport(isValidId ? numericId : null);
  const tableGate = useTableGridGate();
  const { deleteQuery, isDeleting } = useQueries();
  const { devices: queryDevices, isLoading: isLoadingDevices } = usePolicyDevices();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Stable reference for TestQuerySection (query is read-only on this page).
  const queryText = queryDetails?.query || '';
  const getQuery = useCallback(() => queryText, [queryText]);

  const requestedTab = searchParams.get('tab') ?? DEFAULT_QUERY_TAB;
  const activeTab = isQueryDetailTab(requestedTab) ? requestedTab : DEFAULT_QUERY_TAB;

  // Controlled tabs: the URL `?tab=` param is the single source of truth.
  const handleTabChange = useCallback(
    (tabId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('tab', tabId);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  // Register this query as the Mingo "open view" (passive context) so the agent
  // gets the user's working context on the next message; cleared → recent views.
  useTrackOpenView(queryDetails ? { type: OPENFRAME_RECORD_KIND.QUERY, id: queryId, label: queryDetails.name } : null, {
    loading: isLoading,
  });

  const handleBack = useSafeBack(QUERIES_LIST);

  const handleEditQuery = () => {
    router.push(routes.monitoring.queryEdit(queryId));
  };

  const handleDeleteQuery = () => {
    deleteQuery(numericId, {
      onSuccess: () => router.push(QUERIES_LIST),
    });
  };

  if (error || (!isLoading && !queryDetails)) {
    return <QueryLoadFailure error={error} />;
  }
  // While the query loads the page draws itself without it: every read value is its own bar.
  const details = isLoading ? null : queryDetails;

  const actions: PageActionButton[] = [
    {
      label: 'Edit Query',
      icon: <PenEditIcon size={24} className="text-ods-text-secondary" />,
      variant: 'outline',
      onClick: handleEditQuery,
      disabled: !details,
    },
  ];

  const menuActions: ActionsMenuGroup[] = [
    {
      items: [
        {
          id: 'delete-query',
          label: 'Delete Query',
          icon: <TrashIcon />,
          onClick: () => setIsDeleteModalOpen(true),
          disabled: isDeleting || !details,
          danger: true,
        },
      ],
    },
  ];

  return (
    <LoadingWhen loading={!details}>
      <PageLayout
        title={details?.name ?? ''}
        backButton={{
          label: 'Back',
          onClick: handleBack,
        }}
        actions={actions}
        menuActions={menuActions}
        actionsVariant="menu-primary"
        className={PAGE_CLASS}
      >
        {/* Query Info */}
        <div className="rounded-lg border border-ods-border bg-ods-card p-6">
          {/* Always drawn (the first row on screen): a bar while loading, the empty mark for a query with none. The
              description wraps rather than truncating. */}
          <div className="mb-6 flex">
            <InfoCell
              label="Description"
              value={details?.description ? <span className="whitespace-normal">{details.description}</span> : null}
              valueSkeleton={<LoadingParagraph tone="primary" lines={QUERY_DESCRIPTION_SKELETON_LINES} />}
              className={DETAIL_CELL_GAP_CLASS}
            />
          </div>

          <div className="grid grid-cols-2 gap-6 border-t border-ods-border pt-4 content-md:grid-cols-4">
            <InfoCell
              label="Frequency"
              value={details ? formatInterval(details.interval) : ''}
              skeletonWidth="w-24"
              className={DETAIL_CELL_GAP_CLASS}
            />
          </div>
        </div>

        {/* Query + inline test block */}
        {(!details || details.query) && (
          <div className="mt-6 space-y-[var(--spacing-system-xxs)]">
            <h3 className="text-ods-text-secondary text-h5">QUERY</h3>
            <ScriptEditor value={details?.query ?? ''} shell="sql" readOnly height="300px" />
            {/* 8px gap under the editor, matching the section's internal gap
              (the parent's space-y would give 4px). */}
            <TestQuerySection
              getQuery={getQuery}
              hasQuery={Boolean(queryText.trim())}
              devices={queryDevices}
              isLoadingDevices={isLoadingDevices}
              className="!mt-[var(--spacing-system-xsf)]"
            />
          </div>
        )}

        {/* Tabs: Query Results / Assigned Devices */}
        <div className="mt-6">
          <TabNavigation tabs={QUERY_TABS} activeTab={activeTab} onTabChange={handleTabChange}>
            {tabId => (
              <div className="mt-6">
                {tabId === 'devices' ? (
                  <QueryDevicesTable queryId={numericId} query={queryText} />
                ) : (
                  <QueryReportTable
                    data={rows}
                    // Its loading form until the table flag answers too, so it never draws one layout and swaps.
                    loading={!details || isReportLoading || tableGate === 'loading'}
                    layout={tableLayoutFor(tableGate)}
                    emptyState={oneLineEmptyState('No report results available')}
                    columnOrder={['device', 'last_fetched']}
                    showExport={false}
                  />
                )}
              </div>
            )}
          </TabNavigation>
        </div>
        <ConfirmDeleteMonitoringModal
          open={isDeleteModalOpen}
          onOpenChange={setIsDeleteModalOpen}
          itemName={details?.name ?? ''}
          itemType="query"
          onConfirm={handleDeleteQuery}
        />
      </PageLayout>
    </LoadingWhen>
  );
}
