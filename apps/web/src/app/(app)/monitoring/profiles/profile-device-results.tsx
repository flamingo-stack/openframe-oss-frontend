'use client';

import {
  Button,
  type ColumnDef,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tag,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { SectionLoadError } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { isProfileRetryAvailable, PROFILE_STATUSES, type ProfileStatus } from './profile-contract';
import { useProfileDevices, useRetryProfile } from './use-profiles';

type ProfileResultRow = {
  key: string;
  profileId: string | null;
  machineId: string;
  name: string;
  customer: string | null;
  status: string;
  detail: string | null;
  updatedAt: string | null;
  incidentId: string | null;
};

const EMPTY_RESULTS: ProfileResultRow[] = [];

const statusVariants = {
  VERIFIED: 'success',
  VERIFYING: 'selectedCyan',
  PENDING: 'warning',
  FAILED: 'error',
} as const;

export function ProfileStatusTag({ status }: { status: string }) {
  const match = PROFILE_STATUSES.find(entry => entry.value === status);
  return match ? <Tag label={match.label} variant={statusVariants[match.value]} /> : <>—</>;
}

function RetryButton({ profileId, machineId }: { profileId: string; machineId: string }) {
  const retry = useRetryProfile();
  const { toast } = useToast();

  async function retryAssignment() {
    try {
      await retry.mutateAsync({ profileId, machineId });
      toast({ title: 'Profile retry requested', variant: 'success' });
    } catch (error) {
      toast({
        title: 'Could not retry the profile',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    }
  }

  return (
    <Button type="button" variant="outline" onClick={() => void retryAssignment()} loading={retry.isPending}>
      Retry
    </Button>
  );
}

const defaultAnswers: Partial<Record<ProfileStatus, string>> = {
  VERIFIED: 'Applied and checked',
  VERIFYING: 'Waiting for verification',
  PENDING: 'Waiting for the PC',
};

const commonColumns: ColumnDef<ProfileResultRow>[] = [
  { id: 'status', header: 'Status', size: 130, cell: ({ row }) => <ProfileStatusTag status={row.original.status} /> },
  {
    id: 'answer',
    header: 'Answer',
    size: 240,
    cell: ({ row }) => (
      <TruncateText>{row.original.detail || defaultAnswers[row.original.status as ProfileStatus] || '—'}</TruncateText>
    ),
  },
  { id: 'since', header: 'Since', size: 160, cell: ({ row }) => formatDateTime(row.original.updatedAt) },
  {
    id: 'incident',
    header: 'Incident',
    size: 100,
    cell: ({ row }) =>
      row.original.incidentId ? (
        <Link className="text-ods-accent hover:underline" href={routes.incidents.details(row.original.incidentId)}>
          Open
        </Link>
      ) : (
        '—'
      ),
  },
  {
    id: 'retry',
    header: '',
    size: 95,
    cell: ({ row }) => {
      const { machineId, profileId, status } = row.original;
      return profileId && isProfileRetryAvailable(status, profileId) ? (
        <RetryButton profileId={profileId} machineId={machineId} />
      ) : null;
    },
  },
];

const deviceColumns: ColumnDef<ProfileResultRow>[] = [
  {
    id: 'device',
    header: 'Device',
    size: 200,
    cell: ({ row }) => (
      <Link className="hover:underline" href={routes.devices.details(row.original.machineId)}>
        <TruncateText>{row.original.name}</TruncateText>
      </Link>
    ),
  },
  {
    id: 'customer',
    header: 'Customer',
    size: 160,
    cell: ({ row }) => <TruncateText>{row.original.customer ?? '—'}</TruncateText>,
  },
  ...commonColumns,
];

const machineColumns: ColumnDef<ProfileResultRow>[] = [
  {
    id: 'profile',
    header: 'Profile',
    size: 240,
    cell: ({ row }) =>
      row.original.profileId ? (
        <Link className="hover:underline" href={routes.monitoring.profile(row.original.profileId)}>
          <TruncateText>{row.original.name}</TruncateText>
        </Link>
      ) : (
        <TruncateText>{row.original.name}</TruncateText>
      ),
  },
  ...commonColumns,
];

export function ProfileDeviceResults({ profileId }: { profileId: string }) {
  const requestedStatus = useSearchParams().get('status');
  const initialStatus = PROFILE_STATUSES.find(option => option.value === requestedStatus)?.value ?? 'all';
  return <ProfileDeviceResultsTable key={initialStatus} profileId={profileId} initialStatus={initialStatus} />;
}

function ProfileDeviceResultsTable({
  profileId,
  initialStatus,
}: {
  profileId: string;
  initialStatus: ProfileStatus | 'all';
}) {
  const [status, setStatus] = useState(initialStatus);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const query = useProfileDevices(profileId, status === 'all' ? [] : [status], cursors.at(-1) ?? null);
  const page = query.data?.pageInfo;
  const rows = useMemo(
    () =>
      query.data?.edges.map(({ node }) => ({
        key: node.machine.machineId,
        profileId,
        machineId: node.machine.machineId,
        name: node.machine.displayName || node.machine.hostname || node.machine.machineId,
        customer: node.machine.organization?.name ?? null,
        status: node.status,
        detail: node.detail ?? null,
        updatedAt: node.updatedAt ?? null,
        incidentId: node.incidentId ?? null,
      })),
    [query.data, profileId],
  );

  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
        <h2 className="uppercase text-h5">PCs</h2>
        <Select
          value={status}
          onValueChange={value => {
            const selection = PROFILE_STATUSES.find(option => option.value === value);
            setStatus(selection?.value ?? 'all');
            setCursors([null]);
          }}
        >
          <SelectTrigger aria-label="Filter devices by status" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            {PROFILE_STATUSES.map(option => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {query.isError && (
        <SectionLoadError message="Couldn't load device results." onRetry={() => void query.refetch()} />
      )}
      <ProfileResultsTable rows={rows} loading={query.isPending} />
      {(cursors.length > 1 || page?.hasNextPage) && (
        <div className="flex justify-end gap-[var(--spacing-system-s)]">
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetching || cursors.length < 2}
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetching || !page?.hasNextPage}
            onClick={() => {
              if (page?.endCursor) setCursors([...cursors, page.endCursor]);
            }}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}

const RESULT_TABLES = {
  profiles: { columns: machineColumns, gridId: 'device-mdm-profiles', itemName: 'configuration profile' },
  devices: { columns: deviceColumns, gridId: 'mdm-profile-devices', itemName: 'device' },
};

export function ProfileResultsTable({
  rows,
  loading,
  showProfile = false,
}: {
  rows?: ProfileResultRow[];
  loading: boolean;
  showProfile?: boolean;
}) {
  const { columns, gridId, itemName } = showProfile ? RESULT_TABLES.profiles : RESULT_TABLES.devices;
  const grid = useTableGrid(gridId);
  const table = useDataTable({ data: rows ?? EMPTY_RESULTS, columns, getRowId: row => row.key });
  if (loading) return <LiveTable columns={columns} skeletonRows={4} itemName={itemName} {...grid} />;
  return rows ? <LiveTable table={table} skeletonRows={4} itemName={itemName} {...grid} /> : null;
}
