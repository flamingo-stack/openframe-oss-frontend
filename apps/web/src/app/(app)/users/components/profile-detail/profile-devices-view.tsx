import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import type { profileDevicesSection_profile$data } from '@/__generated__/profileDevicesSection_profile.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import type { LinkRecord } from '../user-detail/link-device-modal';
import { ProfileDevicesHeading } from './profile-devices-heading';
import {
  directoriesOf,
  type DirectoryRecord,
  devicesSubtitle,
  directoryRecordRows,
  personDeviceRows,
} from './profile-devices-rows';
import { ProfileDevicesTable } from './profile-devices-table';

type Profile = profileDevicesSection_profile$data;

/**
 * A deprovisioned person and one in Left out cannot be given a device; nor can someone at no customer, whose devices it
 * would be one of. A contact can (7.2, 7.5).
 */
function canBeGivenDevice(profile: Profile): boolean {
  return !profile.notAPerson && !profile.deprovisionedSince && profile.customers.length > 0;
}

export interface ProfileDevicesProps {
  /** Null while the person is read. */
  profile: Profile | null;
  onAdd: () => void;
  onLink: (record: LinkRecord) => void;
}

/** The heading and the table, from the records it is handed; `failed` stands under the person's own devices. */
export function ProfileDevicesView({
  profile,
  records,
  failed,
  onAdd,
  onLink,
}: ProfileDevicesProps & { records: readonly DirectoryRecord[]; failed?: ReactNode }) {
  const loading = useLoadingScope();
  const rows = profile
    ? [...personDeviceRows(profile.devices, directoriesOf(profile)), ...directoryRecordRows(records)]
    : [];
  const empty = !loading && rows.length === 0;
  return (
    <>
      <ProfileDevicesHeading
        subtitle={devicesSubtitle(profile?.displayName ?? 'the person', records)}
        onAdd={!profile || canBeGivenDevice(profile) ? onAdd : undefined}
        disabled={!profile}
      />
      {/* With the records unread, "No device." is not known to be true. */}
      {empty && !failed && <AttentionAlert variant="info" title="No device." />}
      {!empty && <ProfileDevicesTable personId={profile?.id ?? ''} rows={rows} onLink={onLink} />}
      {failed}
    </>
  );
}
