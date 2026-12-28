'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  profileDevicesSection_profile$data,
  profileDevicesSection_profile$key,
} from '@/__generated__/profileDevicesSection_profile.graphql';
import type { profileDevicesSectionRecordsQuery as RecordsQueryType } from '@/__generated__/profileDevicesSectionRecordsQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { markListChanged } from '@/lib/list-refresh';
import { directoryNames, isKeptLink } from '../../utils/person-presentation';
import { LinkDeviceModal, type LinkRecord } from '../user-detail/link-device-modal';
import { AddDeviceModal } from './add-device-modal';
import { LoadFailed } from './load-failed';
import { ProfileDevicesHeading } from './profile-devices-heading';
import {
  type DirectoryRecord,
  devicesSubtitle,
  directoryRecordRows,
  directoryRecords,
  personDeviceRows,
} from './profile-devices-rows';
import { ProfileDevicesTable } from './profile-devices-table';
import { useRefreshProfile } from './use-refresh-profile';

const profileDevicesSectionFragment = graphql`
  fragment profileDevicesSection_profile on Profile {
    id
    displayName
    notAPerson
    deprovisionedSince
    customers {
      organizationId
      name
    }
    linkedAccounts {
      system
      state
    }
    directoryAccounts {
      id
    }
    devices {
      source
      setAt
      setBy {
        firstName
        lastName
        email
      }
      machine {
        id
        machineId
        nickname
        displayName
        hostname
        directorySources
      }
    }
  }
`;

/** The directory records of the person's accounts that no OpenFrame device is linked to. */
const profileDevicesSectionRecordsQuery = graphql`
  query profileDevicesSectionRecordsQuery($id: ID!) {
    profile(id: $id) {
      id
      directoryAccounts {
        id
        devices {
          unmanaged {
            directoryDevice {
              ...profileDevicesRows_record
            }
          }
        }
      }
    }
  }
`;

type Profile = profileDevicesSection_profile$data;

/** The directories the person has an account in, one deleted there included. */
const directoriesOf = (profile: Profile) =>
  profile.linkedAccounts.filter(link => isKeptLink(link.state)).map(link => link.system);

/**
 * A deprovisioned person and one in Left out cannot be given a device; nor can someone at no customer, whose devices it
 * would be one of. A contact can (7.2, 7.5).
 */
function canBeGivenDevice(profile: Profile): boolean {
  return !profile.notAPerson && !profile.deprovisionedSince && profile.customers.length > 0;
}

interface DevicesProps {
  /** Null while the person is read. */
  profile: Profile | null;
  onAdd: () => void;
  onLink: (record: LinkRecord) => void;
}

/** The heading and the table, from the records it is handed; `failed` stands under the person's own devices. */
function Devices({
  profile,
  records,
  failed,
  onAdd,
  onLink,
}: DevicesProps & { records: readonly DirectoryRecord[]; failed?: ReactNode }) {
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

interface RecordsProps extends DevicesProps {
  /** How many records were linked here: each link reads them again. */
  links: number;
}

function DevicesQuery({ profile, links, ...actions }: RecordsProps & { profile: Profile }) {
  const retryKey = useRetryKey();
  // An account the person was given since has no devices in the store: another set of accounts is another read.
  const accounts = profile.directoryAccounts.map(account => account.id).join();
  const data = useLazyLoadQuery<RecordsQueryType>(
    profileDevicesSectionRecordsQuery,
    { id: profile.id },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${links}:${accounts}` },
  );
  const records = (data.profile?.directoryAccounts ?? []).flatMap(account =>
    account.devices.unmanaged.map(({ directoryDevice }) => directoryDevice),
  );
  return <Devices {...actions} profile={profile} records={directoryRecords(records)} />;
}

/** In a loading scope the table draws its loading rows; a person with no directory account has no records to read. */
function DevicesReader({ profile, links, ...actions }: RecordsProps) {
  if (useLoadingScope() || !profile || directoriesOf(profile).length === 0) {
    return <Devices {...actions} profile={profile} records={[]} />;
  }
  return <DevicesQuery {...actions} profile={profile} links={links} />;
}

/** The table waits for the directories' records. */
function DevicesLoader(props: RecordsProps) {
  return (
    <LoadingSuspense live label="Loading devices" gated={!props.profile}>
      <DevicesReader {...props} />
    </LoadingSuspense>
  );
}

/**
 * The devices the person is the primary user of (Figma IAM, 3.2, 3.8, 7.2; CONTRACT.md 0.15 t6), with who gave each and
 * when and Remove on each, then the ones only their directories know, with Link on a record that can be linked (6.10).
 * A failed read of those records costs them alone.
 */
export function ProfileDevicesSection({
  profile: profileKey,
}: {
  profile: profileDevicesSection_profile$key | null | undefined;
}) {
  const profile = useFragment(profileDevicesSectionFragment, profileKey) ?? null;
  const refreshProfile = useRefreshProfile();
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState<LinkRecord | null>(null);
  const [links, setLinks] = useState(0);
  const devices: DevicesProps = { profile, onAdd: () => setAdding(true), onLink: setLinking };

  return (
    <section aria-label="Devices" className="flex flex-col gap-[var(--spacing-system-m)]">
      <ContentErrorBoundary
        fallback={(retry, { isOffline }) => (
          <Devices
            {...devices}
            records={[]}
            failed={
              <LoadFailed
                title={`Couldn't load devices from ${profile ? directoryNames(directoriesOf(profile)) : 'the directory'}.`}
                retry={retry}
                isOffline={isOffline}
              />
            }
          />
        )}
      >
        <DevicesLoader {...devices} links={links} />
      </ContentErrorBoundary>
      {adding && profile && (
        <AddDeviceModal
          person={{ id: profile.id, name: profile.displayName }}
          customers={profile.customers}
          onClose={() => setAdding(false)}
        />
      )}
      {linking && profile && (
        <LinkDeviceModal
          key={linking.id}
          record={linking}
          onClose={() => setLinking(null)}
          onLinked={() => {
            setLinking(null);
            // The record leaves the list, and its device may become the person's.
            setLinks(count => count + 1);
            refreshProfile(profile.id);
            markListChanged('directoryUsers');
          }}
        />
      )}
    </section>
  );
}
