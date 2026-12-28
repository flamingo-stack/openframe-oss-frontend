'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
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
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  noAutoUpdateDevicesModalQuery as NoAutoUpdateDevicesModalQueryType,
  noAutoUpdateDevicesModalQuery$data,
} from '@/__generated__/noAutoUpdateDevicesModalQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { ValueText } from '@/app/components/shared/value-text';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { CANT_MANAGE_COLUMNS_WITH_OPEN, CantManageDevicesTable } from './cant-manage-devices-table';
import { MachineNameCell } from './machine-name-cell';
import { LIST_MODAL_WIDTH, ModalTable, OPEN_DEVICE_COLUMN } from './modal-table';

/** The most devices the list reads; the heading says how many there are in all, and a note says when it stops short. */
const DEVICES_LIMIT = 100;

/**
 * The devices no policy names that a policy can take (`osUpdatePolicyAssignableDevices`), and those OpenFrame cannot
 * manage (design P1d), which the backend lists in the Turn On for All preview.
 */
const noAutoUpdateDevicesModalQuery = graphql`
  query noAutoUpdateDevicesModalQuery($filter: DeviceFilterInput, $organizationIds: [String!], $first: Int) {
    osUpdatePolicyAssignableDevices(filter: $filter, first: $first) {
      filteredCount
      edges {
        node {
          id
          machineId
          organization {
            name
          }
          ...machineNameCell_device
        }
      }
    }
    osUpdatePolicyTurnOnPreview(organizationIds: $organizationIds) {
      notManageableDeviceCount
      notManageableDevices {
        ...cantManageDevicesTable_devices
      }
    }
  }
`;

type DeviceRow = noAutoUpdateDevicesModalQuery$data['osUpdatePolicyAssignableDevices']['edges'][number]['node'];

const getRowId = (row: DeviceRow) => row.id;
const rowHref = (row: DeviceRow) => (row.machineId ? routes.devices.details(row.machineId) : null);

const COLUMNS: ColumnDef<DeviceRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<DeviceRow> }) => <MachineNameCell device={row.original} />,
    size: 320,
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<DeviceRow> }) => <ValueText value={row.original.organization?.name} />,
    size: 320,
  },
  openRowColumn<DeviceRow>(OPEN_DEVICE_COLUMN, row => ({ label: 'Open device in new tab', href: rowHref(row) })),
];

interface NoAutoUpdateDevicesModalProps {
  isOpen: boolean;
  onClose: () => void;
  organizationIds: readonly string[];
  /** Opens Turn On for All in its place. */
  onTurnOn: () => void;
}

export function NoAutoUpdateDevicesModal({
  isOpen,
  onClose,
  organizationIds,
  onTurnOn,
}: NoAutoUpdateDevicesModalProps) {
  // RBAC: putting the devices in auto-update policies needs Manage on Software.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');
  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} className={LIST_MODAL_WIDTH}>
      <ModalV2Header>
        <ModalV2Title>Devices with no auto-update</ModalV2Title>
      </ModalV2Header>
      {isOpen && <NoAutoUpdateDevicesContent organizationIds={organizationIds} />}
      <ModalV2Footer>
        <Button variant="outline" onClick={onClose} className="flex-1">
          Close
        </Button>
        <RequirementTooltip requires={requires} className="flex-1">
          <Button variant="accent" onClick={onTurnOn} disabled={isUnmet(requires)} className="flex-1">
            Turn On for All
          </Button>
        </RequirementTooltip>
      </ModalV2Footer>
    </ModalV2>
  );
}

/** The list's read, the whole output of its own component: in its scope the body draws its loading form. */
function NoAutoUpdateDevicesContent({ organizationIds }: { organizationIds: readonly string[] }) {
  return (
    <LoadingSuspense label="Loading the devices with no auto-update">
      <NoAutoUpdateDevicesBody organizationIds={organizationIds} />
    </LoadingSuspense>
  );
}

function NoAutoUpdateDevicesBody({ organizationIds }: { organizationIds: readonly string[] }) {
  if (useLoadingScope()) {
    return (
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <section className="flex flex-col gap-[var(--spacing-system-xs)]">
          <h3 className="text-ods-text-primary text-h3">Without a policy</h3>
          <TextLineSkeleton type="h6" className="w-24" />
          <ModalTable rows={null} columns={COLUMNS} getRowId={getRowId} />
        </section>
      </ModalV2Content>
    );
  }
  return <NoAutoUpdateDevicesList organizationIds={organizationIds} />;
}

function NoAutoUpdateDevicesList({ organizationIds }: { organizationIds: readonly string[] }) {
  const ids = organizationIds.length > 0 ? [...organizationIds] : null;
  const data = useLazyLoadQuery<NoAutoUpdateDevicesModalQueryType>(
    noAutoUpdateDevicesModalQuery,
    { filter: ids ? { organizationIds: ids } : null, organizationIds: ids, first: DEVICES_LIMIT },
    { fetchPolicy: 'network-only' },
  );
  const rows = data.osUpdatePolicyAssignableDevices.edges.map(edge => edge.node);
  const total = data.osUpdatePolicyAssignableDevices.filteredCount;
  const notManageable = data.osUpdatePolicyTurnOnPreview.notManageableDeviceCount;

  return (
    <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
      <ModalSection title="Without a policy" count={total}>
        {total > 0 ? (
          <>
            <ModalTable rows={rows} columns={COLUMNS} getRowId={getRowId} rowHref={rowHref} />
            {total > rows.length && (
              <p className="text-ods-text-secondary text-h6">
                {`Showing the first ${pluralize(rows.length, 'device')} of ${total}.`}
              </p>
            )}
          </>
        ) : (
          <p className="text-ods-text-secondary text-h6">
            Every device OpenFrame can manage is in an auto-update policy.
          </p>
        )}
      </ModalSection>
      {notManageable > 0 && (
        <ModalSection title="OpenFrame can't manage" count={notManageable}>
          <CantManageDevicesTable
            devices={data.osUpdatePolicyTurnOnPreview.notManageableDevices}
            columns={CANT_MANAGE_COLUMNS_WITH_OPEN}
          />
        </ModalSection>
      )}
    </ModalV2Content>
  );
}

/** A titled part of the modal (design P1d): its name, how many devices, then their table. */
function ModalSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xs)]">
      <h3 className="text-ods-text-primary text-h3">{title}</h3>
      <p className="text-ods-text-secondary text-h6">{pluralize(count, 'device')}</p>
      {children}
    </section>
  );
}
