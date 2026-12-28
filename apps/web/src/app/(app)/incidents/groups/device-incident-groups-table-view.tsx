'use client';

import { AlertTriangleIcon, CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ActionsMenuDropdown, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPageInfo, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { usePagedTable } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import type { InsightSource } from '@/generated/schema-enums';
import { gridActionsTrigger } from '../components/grid-actions-trigger';
import { mingoActionFor, useFixWithMingo } from '../hooks/use-fix-with-mingo';
import { useLatestIncidentDialogs } from '../hooks/use-incident-dialogs';
import { type MingoIncident, mingoIncidentId } from '../utils/fix-with-mingo-draft';
import {
  type DeviceIncident,
  type DeviceIncidentRow,
  DEVICE_COLUMNS,
  deviceIncidentColumns,
  incidentHref,
} from './device-incident-groups-columns';
import type { CountedOption, MemberStatusFilter } from './incident-member-labels';
import { isOpenMember } from './insight-group-member-fields';
import { insightGroupGlobalId } from './insight-group-route';
import { ResolveIncidentGroupDialog, type ResolveIncidentGroupTarget } from './resolve-incident-group-dialog';
import { useIncidentGroupActions } from './use-incident-group-actions';

export const DEVICE_PAGE_SIZE = 20;
/**
 * The device page's prefix for this tab's params, as the per-finding table has it: `incidentsStatus`,
 * `incidentsSource`, the pager's.
 */
export const DEVICE_PREFIX = 'incidents';
export const DEVICE_TABLE_KEY = 'device-incident-groups';
/** The row menu's accessible name, the loading row's trigger and the loaded one's. */
export const ROW_ACTIONS_LABEL = 'Incident actions';

/** What the funnels have chosen; the keys are the URL's params and name the columns. */
interface ChosenFilters {
  status: MemberStatusFilter[];
  source: InsightSource[];
}

/** One answer of the tab's operation, whichever operation it was. */
interface DevicePageAnswer {
  incidents: DeviceIncident[];
  pageInfo: CursorPageInfo;
  /** The funnels' options, counted; no sources without `withSource`. */
  options: Record<keyof ChosenFilters, CountedOption[]>;
  refetch: () => Promise<void>;
}

export interface DeviceTableViewProps {
  /** `incident-source`: the rows say what opened each incident, and the Source funnel narrows them. */
  withSource: boolean;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  chosen: ChosenFilters;
  onChosenChange: (chosen: Record<keyof ChosenFilters, string[]>) => void;
  /** What a device that has never had an incident shows in place of the table. */
  emptyState: ReactNode;
  page: DevicePageAnswer;
}

/** What a table with no rows says. With no status chosen it lists the open ones only, which it then names. */
function emptyText({ status, source }: ChosenFilters): string {
  if (source.length > 0) {
    return status.length > 0
      ? 'No incident on this device matches these filters.'
      : 'No open incident on this device has this source. Choose Resolved in the status filter to see past ones.';
  }
  return status.length > 0
    ? 'No incident has this status on this device.'
    : 'No incident is open on this device. Choose Resolved in the status filter to see past ones.';
}

function toMingoIncident({ member, title, insightGroupId }: DeviceIncident): MingoIncident {
  const { id, insightId, machineId, deviceName } = member;
  return { id, insightId, insightGroupId, title, machineId, deviceName };
}

/** Each incident with its Mingo button: one that has a chat already reopens it instead of starting another. */
function useMingoRows(incidents: DeviceIncident[]): DeviceIncidentRow[] {
  const controls = useFixWithMingo();
  const sessions = useLatestIncidentDialogs(incidents.map(incident => mingoIncidentId(toMingoIncident(incident))));
  return incidents.map(incident => {
    const target = toMingoIncident(incident);
    return { ...incident, mingoAction: mingoActionFor(target, sessions[mingoIncidentId(target)], controls) };
  });
}

/** The tab's table over one page: its funnels, each row's ⋯ menu, Mingo and open buttons, and the resolve dialog. */
export function DeviceTableView({
  withSource,
  isPending,
  pager,
  chosen,
  onChosenChange,
  emptyState,
  page,
}: DeviceTableViewProps) {
  const router = useRouter();
  const tableGrid = useTableGrid(DEVICE_TABLE_KEY);
  const { incidents, pageInfo, options, refetch } = page;
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: incidents.length,
    prefix: DEVICE_PREFIX,
    refetch,
    isPending,
  });
  const rows = useMingoRows(incidents);
  const noMingo = useMingoHidden();
  const actions = useIncidentGroupActions();
  const resolveRequires = usePermissionRequirement('INCIDENTS_MANAGE');
  const [resolveTarget, setResolveTarget] = useState<ResolveIncidentGroupTarget | null>(null);

  const columns = deviceIncidentColumns({
    options,
    withSource,
    withMingo: !noMingo,
    renderActions: (row, grid) => (
      <ActionsMenuDropdown
        customTrigger={grid ? gridActionsTrigger(ROW_ACTIONS_LABEL) : undefined}
        groups={[
          {
            items: [
              ...(row.insightGroupId && isOpenMember(row.member)
                ? [
                    {
                      id: 'resolve',
                      label: 'Resolve on This Device…',
                      icon: <CheckCircleIcon className="size-6 text-ods-text-secondary" />,
                      requires: resolveRequires,
                      onClick: () =>
                        setResolveTarget({
                          id: insightGroupGlobalId(row.insightGroupId ?? ''),
                          title: row.title,
                          insightGroupId: row.insightGroupId ?? '',
                          insightIds: [row.member.id],
                        }),
                    },
                  ]
                : []),
              {
                id: 'open-incident',
                label: 'Open Incident',
                icon: <AlertTriangleIcon className="size-6 text-ods-text-secondary" />,
                onClick: () => router.push(incidentHref(row)),
              },
            ],
          },
        ]}
      />
    ),
  });
  const columnFilters = (['source', 'status'] as const)
    .filter(key => chosen[key].length > 0)
    .map(key => ({ id: DEVICE_COLUMNS[key].id, value: chosen[key] as string[] }));
  const table = useDataTable<DeviceIncidentRow>({
    data: rows,
    columns,
    getRowId: row => row.member.id,
    enableSorting: false,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const valueOf = (key: keyof ChosenFilters) => {
        const value = next.find(entry => entry.id === DEVICE_COLUMNS[key].id)?.value;
        return Array.isArray(value) ? value.map(String) : [];
      };
      onChosenChange({ status: valueOf('status'), source: valueOf('source') });
    },
  });

  // The facet counts every status, but only of the chosen sources: it says the device has never had an incident only
  // while no source is chosen.
  if (!isPending && chosen.source.length === 0 && options.status.every(option => option.count === 0)) return emptyState;

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={DEVICE_PAGE_SIZE}
        itemName="incident"
        isPending={isPending}
        emptyState={oneLineEmptyState(emptyText(chosen))}
        rowHref={incidentHref}
        pager={paged.pager}
        refresh={paged.refresh}
      />
      <ResolveIncidentGroupDialog
        key={resolveTarget ? `resolve:${resolveTarget.id}:${resolveTarget.insightIds?.join(',')}` : 'resolve-closed'}
        target={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolve={(target, insightIds) => actions.resolve(target, insightIds, () => setResolveTarget(null))}
        isPending={actions.isResolving}
      />
    </>
  );
}
