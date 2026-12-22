'use client';

import { CheckCircleIcon, MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ActionsMenuDropdown, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPageInfo, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import type { incidentMemberLabels_statusFacet$key } from '@/__generated__/incidentMemberLabels_statusFacet.graphql';
import { oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePagedTable } from '@/app/hooks/use-paged-table';
import { routes } from '@/lib/routes';
import { IncidentAttackTechniqueLink } from '../components/incident-attack-technique-link';
import { affectedColumns, type AffectedIncidentMember, COLUMNS_LAYOUT } from './incident-group-affected-columns';
import { gridActionsTrigger } from './incident-group-menu-items';
import { type MemberStatusFilter, memberStatusOptions } from './incident-member-labels';
import { type IncidentGroupMember, isDeviceMember, isOpenMember, memberDeviceId } from './insight-group-member-fields';

export const AFFECTED_PAGE_SIZE = 20;
/** The pager's and the funnel's URL prefix: the details page also carries `id`, `tab` and overlay params. */
export const AFFECTED_PREFIX = 'affected';
export const AFFECTED_TABLE_KEY = 'incident-affected';

/** One answer of the tab's operation, whichever operation it was. */
interface AffectedPageAnswer {
  rows: AffectedIncidentMember[];
  pageInfo: CursorPageInfo;
  /** The Status funnel's counts and the range's total. */
  facets: {
    readonly statuses: ReadonlyArray<incidentMemberLabels_statusFacet$key>;
    readonly filteredCount?: number | null;
  };
  refetch: () => Promise<void>;
}

export interface AffectedTableViewProps {
  /** `incident-affected`: each row is named by what its finding is about. */
  affected: boolean;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  /** The Status funnel's choice and its change. */
  chosen: MemberStatusFilter[];
  onChosenChange: (status: string[]) => void;
  /** The incident is still open: an open member's row offers Resolve, through the caller's dialog. */
  open: boolean;
  onResolveDevice: (member: IncidentGroupMember) => void;
  page: AffectedPageAnswer;
}

/** The Affected tab's table over one page: its Status funnel, each row's ⋯ menu, and the device page a device opens. */
export function AffectedTableView({
  affected,
  isPending,
  pager,
  chosen,
  onChosenChange,
  open,
  onResolveDevice,
  page,
}: AffectedTableViewProps) {
  const router = useRouter();
  // With `incident-affected` a row may be a user or a cloud tenant: the table stops calling them devices.
  const noun = affected ? 'item' : 'device';
  const tableGrid = useTableGrid(AFFECTED_TABLE_KEY);
  const { rows, pageInfo, facets, refetch } = page;
  const paged = usePagedTable({ pager, pageInfo, rowCount: rows.length, prefix: AFFECTED_PREFIX, refetch, isPending });

  const columns = affectedColumns({
    statusOptions: memberStatusOptions(facets.statuses),
    affected,
    renderActions: (member, grid) => {
      const deviceId = memberDeviceId(member);
      const kind = isDeviceMember(member) ? 'Device' : 'Item';
      const items = [
        ...(open && isOpenMember(member)
          ? [
              {
                id: 'resolve',
                label: `Resolve This ${kind}…`,
                icon: <CheckCircleIcon className="size-6 text-ods-text-secondary" />,
                onClick: () => onResolveDevice(member),
              },
            ]
          : []),
        ...(isDeviceMember(member)
          ? [
              {
                id: 'open-device',
                label: 'Open Device',
                icon: <MonitorIcon className="size-6 text-ods-text-secondary" />,
                disabled: deviceId === null,
                onClick: () => deviceId && router.push(routes.devices.details(deviceId)),
              },
            ]
          : []),
      ];
      if (items.length === 0) return null;
      return (
        <ActionsMenuDropdown
          customTrigger={grid ? gridActionsTrigger(`${kind} actions`) : undefined}
          groups={[{ items }]}
        />
      );
    },
  });
  const columnFilters = chosen.length > 0 ? [{ id: COLUMNS_LAYOUT.status.id, value: chosen }] : [];
  const table = useDataTable<AffectedIncidentMember>({
    data: rows,
    columns,
    getRowId: member => member.id,
    enableSorting: false,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const value = next.find(entry => entry.id === COLUMNS_LAYOUT.status.id)?.value;
      onChosenChange(Array.isArray(value) ? value.map(String) : []);
    },
  });

  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={AFFECTED_PAGE_SIZE}
      stickyHeader={false}
      itemName={noun}
      totalCount={facets.filteredCount ?? undefined}
      isPending={isPending}
      emptyState={oneLineEmptyState(
        chosen.length > 0
          ? `No ${noun} has this status. Clear the Status filter to see every ${noun}.`
          : `No ${noun}s.`,
      )}
      rowHref={member => {
        const deviceId = memberDeviceId(member);
        return deviceId ? routes.devices.details(deviceId) : null;
      }}
      renderSubRow={member =>
        member.attackTechnique && (
          <div className="px-[var(--spacing-system-m)] py-[var(--spacing-system-xs)]">
            <IncidentAttackTechniqueLink technique={member.attackTechnique} />
          </div>
        )
      }
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}
