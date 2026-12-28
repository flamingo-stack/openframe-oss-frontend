'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  Button,
  type ColumnDef,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
  type Row,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  osVersionDevicesModalQuery as OsVersionDevicesModalQueryType,
  osVersionDevicesModalQuery$data,
} from '@/__generated__/osVersionDevicesModalQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { ValueText } from '@/app/components/shared/value-text';
import { parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { LIST_MODAL_WIDTH, ModalTable, OPEN_DEVICE_COLUMN } from '../shared/modal-table';
import { DELETED_DEVICE_NAME, osVersionLabel } from '../shared/os-update-presentation';
import type { OsVersionRow } from './os-version-row';
import { OsVersionSupportAdvice } from './os-version-support-advice';

const DEVICES_LIMIT = 100;

const osVersionDevicesModalQuery = graphql`
  query osVersionDevicesModalQuery($osVersion: String!, $organizationIds: [String!], $first: Int) {
    osVersionDevices(osVersion: $osVersion, organizationIds: $organizationIds, first: $first) {
      edges {
        node {
          machineId
          machine {
            hostname
            displayName
            nickname
            model
            lastSeen
            organization {
              name
            }
          }
        }
      }
    }
  }
`;

type DeviceRow = osVersionDevicesModalQuery$data['osVersionDevices']['edges'][number]['node'];

const getRowId = (row: DeviceRow) => row.machineId;
const rowHref = (row: DeviceRow) => (row.machineId ? routes.devices.details(row.machineId) : null);

function lastSeenLabel(row: DeviceRow): string | null {
  const lastSeen = row.machine?.lastSeen ? parseInstant(row.machine.lastSeen) : null;
  return lastSeen ? formatRelativeTime(lastSeen) : null;
}

/** A loading row (`loadingPlaceholderRows`) holds no device: every cell reads its machine as possibly absent. */
const COLUMNS: ColumnDef<DeviceRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<DeviceRow> }) => (
      <ValueText value={row.original.machineId ? getDeviceName(row.original.machine) || DELETED_DEVICE_NAME : null} />
    ),
    size: 220,
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<DeviceRow> }) => <ValueText value={row.original.machine?.organization?.name} />,
    size: 180,
  },
  {
    id: 'model',
    header: 'Model',
    cell: ({ row }: { row: Row<DeviceRow> }) => <ValueText value={row.original.machine?.model} />,
    size: 200,
    meta: { hideAt: 'md' },
  },
  {
    id: 'lastSeen',
    header: 'Last Seen',
    cell: ({ row }: { row: Row<DeviceRow> }) => <ValueText value={lastSeenLabel(row.original)} skeletonWidth="w-24" />,
    size: 140,
  },
  openRowColumn<DeviceRow>(OPEN_DEVICE_COLUMN, row => ({ label: 'Open device in new tab', href: rowHref(row) })),
];

interface VersionDevicesProps {
  version: OsVersionRow;
  organizationIds: readonly string[];
  /** The newest version on the fleet's devices, which the advice names. */
  newestVersion: string | null;
}

interface OsVersionDevicesModalProps extends Omit<VersionDevicesProps, 'version'> {
  version: OsVersionRow | null;
  onClose: () => void;
}

/** One Windows version's devices (design O2): which to upgrade once Microsoft stops updating the version. */
export function OsVersionDevicesModal({
  version,
  onClose,
  organizationIds,
  newestVersion,
}: OsVersionDevicesModalProps) {
  return (
    <ModalV2 isOpen={!!version} onClose={onClose} className={LIST_MODAL_WIDTH}>
      <ModalV2Header>
        <ModalV2Title>{version ? osVersionLabel(version.osVersion) : ''}</ModalV2Title>
      </ModalV2Header>
      {version && (
        <OsVersionDevicesContent version={version} organizationIds={organizationIds} newestVersion={newestVersion} />
      )}
      <ModalV2Footer>
        <Button variant="outline" onClick={onClose} className="flex-1">
          Close
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}

/** The version's devices, under a boundary that comes and goes with the modal: each opening is a new read (`useRetryKey`). */
function OsVersionDevicesContent(props: VersionDevicesProps) {
  return (
    <ContentErrorBoundary message="Couldn't load the devices.">
      <OsVersionDevicesLoading {...props} />
    </ContentErrorBoundary>
  );
}

/** The devices' loading boundary, the whole output of its own component: in its scope the reader draws its loading form. */
function OsVersionDevicesLoading(props: VersionDevicesProps) {
  return (
    <LoadingSuspense label="Loading the devices">
      <OsVersionDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function OsVersionDevicesReader(props: VersionDevicesProps) {
  if (useLoadingScope()) return <OsVersionDevicesBody {...props} rows={null} />;
  return <OsVersionDevicesList {...props} />;
}

function OsVersionDevicesList(props: VersionDevicesProps) {
  const { version, organizationIds } = props;
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<OsVersionDevicesModalQueryType>(
    osVersionDevicesModalQuery,
    {
      osVersion: version.osVersion,
      organizationIds: organizationIds.length > 0 ? [...organizationIds] : null,
      first: DEVICES_LIMIT,
    },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return <OsVersionDevicesBody {...props} rows={data.osVersionDevices.edges.map(edge => edge.node)} />;
}

/** The advice and the devices; `rows` null while they are read. The list stops at the first {@link DEVICES_LIMIT}. */
function OsVersionDevicesBody({
  version,
  newestVersion,
  rows,
}: Omit<VersionDevicesProps, 'organizationIds'> & { rows: readonly DeviceRow[] | null }) {
  return (
    <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
      <OsVersionSupportAdvice version={version} newestVersion={newestVersion} />
      <ModalTable rows={rows} columns={COLUMNS} getRowId={getRowId} rowHref={rowHref} />
      {rows && version.deviceCount > rows.length && (
        <p className="text-ods-text-secondary text-h6">
          {`Showing the first ${pluralize(rows.length, 'device')} of ${version.deviceCount}.`}
        </p>
      )}
    </ModalV2Content>
  );
}
