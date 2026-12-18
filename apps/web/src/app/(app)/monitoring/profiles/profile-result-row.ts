import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql, readInlineData } from 'react-relay';
import type { profileResultRow_machine$key } from '@/__generated__/profileResultRow_machine.graphql';
import type { Instant } from '@/lib/graphql-scalars';

export type ProfileResultRow = {
  key: string;
  profileId: string | null;
  machineId: string;
  name: string;
  customer: { id: string; name: string } | null;
  status: string;
  detail: string | null;
  updatedAt: Instant | null;
  incidentId: string | null;
};

/** The device of a row of a profile's devices, or of the Disk encryption page's: both tables spread it. */
export const profileResultRowMachineFragment = graphql`
  fragment profileResultRow_machine on Machine @inline {
    machineId
    nickname
    hostname
    displayName
    organization {
      organizationId
      name
    }
  }
`;

/** A device table's row as far as its device goes: keyed by the PC, named as everywhere (or by its id). */
export function readProfileResultMachine(
  ref: profileResultRow_machine$key,
): Pick<ProfileResultRow, 'key' | 'machineId' | 'name' | 'customer'> {
  const machine = readInlineData(profileResultRowMachineFragment, ref);
  return {
    key: machine.machineId,
    machineId: machine.machineId,
    name:
      getDeviceName({ nickname: machine.nickname, hostname: machine.hostname, displayName: machine.displayName }) ||
      machine.machineId,
    customer: machine.organization
      ? { id: machine.organization.organizationId, name: machine.organization.name }
      : null,
  };
}
