import type { ColumnDef, Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type {
  addedDeviceColumns_target$data,
  addedDeviceColumns_target$key,
} from '@/__generated__/addedDeviceColumns_target.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { routes } from '@/lib/routes';
import { MachineNameCell } from '../machine-name-cell';
import { readTurnOnTarget, targetName } from './turn-on-targets';

/** The action's name: the devices modal's button and the preview's confirm button. */
export const TURN_ON_FOR_ALL_LABEL = 'Turn On for All';

const addedDeviceColumnsFragment = graphql`
  fragment addedDeviceColumns_target on OsUpdatePolicyTurnOnTarget @inline {
    ...turnOnTargets_target
    # 100 is the most the backend pages by: the list says when a policy takes more.
    addedDevices(first: 100) {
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
  }
`;

/** A device that joins, and the policy that takes it: a row of the preview's table. */
export interface AddedDeviceRow {
  device: addedDeviceColumns_target$data['addedDevices']['edges'][number]['node'];
  policy: string;
}

/** The devices of every target, policy by policy in the backend's order. */
export function addedDeviceRows(targets: readonly addedDeviceColumns_target$key[]): AddedDeviceRow[] {
  return targets.flatMap(ref => {
    const target = readInlineData(addedDeviceColumnsFragment, ref);
    const policy = targetName(readTurnOnTarget(target));
    return target.addedDevices.edges.map(({ node }) => ({ device: node, policy }));
  });
}

/** The preview's table (design U1d): the device, its customer and the policy it joins. A loading row holds an id only. */
export const ADDED_DEVICE_COLUMNS: ColumnDef<AddedDeviceRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<AddedDeviceRow> }) => <MachineNameCell device={row.original.device} />,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<AddedDeviceRow> }) => <ValueText value={row.original.device?.organization?.name} />,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'policy',
    header: 'Policy',
    cell: ({ row }: { row: Row<AddedDeviceRow> }) => <ValueText value={row.original.policy} />,
    meta: { width: 'flex-1 min-w-0' },
  },
];

export const addedDeviceRowId = (row: AddedDeviceRow) => row.device.id;
export const addedDeviceHref = (row: AddedDeviceRow) => routes.devices.details(row.device.machineId, { tab: 'os' });
