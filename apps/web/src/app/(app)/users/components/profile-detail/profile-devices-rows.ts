import { graphql, readInlineData } from 'react-relay';
import type {
  profileDevicesRows_record$data,
  profileDevicesRows_record$key,
} from '@/__generated__/profileDevicesRows_record.graphql';
import type { profileDevicesSection_profile$data } from '@/__generated__/profileDevicesSection_profile.graphql';
import { toLinkMachine } from '@/graphql/directory/link-machine-fields';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { isKeptLink } from '../../utils/person-presentation';
import { deviceAddedBy, machineName } from '../../utils/primary-user-presentation';
import { linkedSystemName } from '../../utils/profile-presentation';
import type { LinkRecord } from '../user-detail/link-device-modal';

/** A device a directory knows and OpenFrame does not. */
const profileDevicesRowsRecordFragment = graphql`
  fragment profileDevicesRows_record on OrgDevice @inline {
    id
    displayName
    source
    linkable
    suggestions {
      machine {
        ...linkMachineFields_machine
      }
    }
  }
`;

/** A row as its cells read it; every field but `id` is absent on a loading row. */
export interface ProfileDeviceRow {
  id: string;
  /** The OpenFrame device; none on a record only the directory has. */
  machineId?: string;
  name?: string;
  addedBy?: string;
  /** "Managed", or null for a record no OpenFrame device is linked to. */
  status?: string | null;
  addedOn?: string;
  /** What Link opens with; absent on a record that cannot be linked (a phone, any Google Workspace record). */
  link?: LinkRecord;
}

type PersonDevice = profileDevicesSection_profile$data['devices'][number];
export type DirectoryRecord = profileDevicesRows_record$data;

/** The directories the person has an account in, one deleted there included. */
export const directoriesOf = (profile: Pick<profileDevicesSection_profile$data, 'linkedAccounts'>) =>
  profile.linkedAccounts.filter(link => isKeptLink(link.state)).map(link => link.system);

/** The devices the person is the primary user of; `systems` are the directories they have an account in. */
export function personDeviceRows(devices: readonly PersonDevice[], systems: readonly string[]): ProfileDeviceRow[] {
  return devices.map(({ machine, source, setBy, setAt }) => ({
    id: machine.id,
    machineId: machine.machineId,
    name: machineName(machine),
    addedBy: deviceAddedBy({ source, setBy, directorySources: machine.directorySources }, systems),
    status: 'Managed',
    // The directory gives no time.
    addedOn: setAt ? formatDateTime(parseInstant(setAt)) : EMPTY_VALUE,
  }));
}

/** The records of all the person's accounts, each once: two accounts can be seen on one device. */
export function directoryRecords(refs: readonly profileDevicesRows_record$key[]): DirectoryRecord[] {
  const records = refs.map(ref => readInlineData(profileDevicesRowsRecordFragment, ref));
  return [...new Map(records.map(record => [record.id, record])).values()];
}

export function directoryRecordRows(records: readonly DirectoryRecord[]): ProfileDeviceRow[] {
  return records.map(record => {
    const directory = linkedSystemName(record.source);
    return {
      id: record.id,
      name: record.displayName,
      addedBy: directory,
      status: null,
      addedOn: EMPTY_VALUE,
      link: record.linkable
        ? {
            id: record.id,
            name: record.displayName,
            origin: directory,
            suggestions: record.suggestions.map(({ machine }) => toLinkMachine(machine)),
          }
        : undefined,
    };
  });
}

/** What the table holds; the directories are named only where they add records of their own (Figma IAM, 3.2, 3.8). */
export function devicesSubtitle(name: string, records: readonly Pick<DirectoryRecord, 'source'>[]): string {
  const own = `Devices where ${name} is the primary user`;
  if (records.length === 0) return `${own}.`;
  const directories = [...new Set(records.map(record => linkedSystemName(record.source)))];
  return `${own}, and devices only ${directories.join(' or ')} knows about.`;
}
