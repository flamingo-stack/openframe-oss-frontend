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
import { EMPTY_VALUE } from '@/lib/empty-value';
import { routes } from '@/lib/routes';
import { ModalTable } from '../shared/modal-table';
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

const COLUMNS: ColumnDef<DeviceRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<DeviceRow> }) => getDeviceName(row.original.machine) || DELETED_DEVICE_NAME,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<DeviceRow> }) => row.original.machine?.organization?.name ?? EMPTY_VALUE,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'model',
    header: 'Model',
    cell: ({ row }: { row: Row<DeviceRow> }) => row.original.machine?.model ?? EMPTY_VALUE,
    meta: { width: 'flex-1 min-w-0', hideAt: 'md' },
  },
  {
    id: 'lastSeen',
    header: 'Last Seen',
    cell: ({ row }: { row: Row<DeviceRow> }) =>
      row.original.machine?.lastSeen ? formatRelativeTime(row.original.machine.lastSeen) : EMPTY_VALUE,
    meta: { width: 'w-[140px]' },
  },
];

const getRowId = (row: DeviceRow) => row.machineId;
const rowHref = (row: DeviceRow) => routes.devices.details(row.machineId);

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
    <ModalV2 isOpen={!!version} onClose={onClose} size="wide">
      <ModalV2Header>
        <ModalV2Title>{version ? osVersionLabel(version.osVersion) : ''}</ModalV2Title>
      </ModalV2Header>
      {version && (
        <OsVersionDevicesContent version={version} organizationIds={organizationIds} newestVersion={newestVersion} />
      )}
      <ModalV2Footer>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}

/** The version's devices, the whole output of its own component: in its scope the reader draws its loading form. */
function OsVersionDevicesContent(props: VersionDevicesProps) {
  return (
    <LoadingSuspense label="Loading the devices">
      <OsVersionDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function OsVersionDevicesReader(props: VersionDevicesProps) {
  if (useLoadingScope()) return <ModalV2Content>{null}</ModalV2Content>;
  return <OsVersionDevicesList {...props} />;
}

function OsVersionDevicesList({ version, organizationIds, newestVersion }: VersionDevicesProps) {
  const data = useLazyLoadQuery<OsVersionDevicesModalQueryType>(
    osVersionDevicesModalQuery,
    {
      osVersion: version.osVersion,
      organizationIds: organizationIds.length > 0 ? [...organizationIds] : null,
      first: DEVICES_LIMIT,
    },
    { fetchPolicy: 'store-and-network' },
  );
  const rows = data.osVersionDevices.edges.map(edge => edge.node);

  return (
    <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
      <OsVersionSupportAdvice version={version} deviceCount={rows.length} newestVersion={newestVersion} />
      <ModalTable rows={rows} columns={COLUMNS} getRowId={getRowId} rowHref={rowHref} />
    </ModalV2Content>
  );
}
