'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  profileDevicesSection_profile$data,
  profileDevicesSection_profile$key,
} from '@/__generated__/profileDevicesSection_profile.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import { isContact, isKeptLink } from '../../utils/person-presentation';
import { deviceAddedBy, machineName } from '../../utils/primary-user-presentation';
import { AddDeviceModal } from './add-device-modal';
import type { ProfileDeviceRow } from './profile-devices-columns';
import { ProfileDevicesTable } from './profile-devices-table';
import { ADD_DEVICE_LABEL } from './use-add-device';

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

type Profile = profileDevicesSection_profile$data;

function toDeviceRow(
  { machine, source, setBy, setAt }: Profile['devices'][number],
  systems: string[],
): ProfileDeviceRow {
  return {
    id: machine.id,
    machineId: machine.machineId,
    name: machineName(machine),
    addedBy: deviceAddedBy({ source, setBy, directorySources: machine.directorySources }, systems),
    // The directory gives no time.
    addedOn: setAt ? formatDateTime(parseInstant(setAt)) : EMPTY_VALUE,
  };
}

/**
 * A contact (7.2), a deprovisioned person and one marked not a person cannot be given a device; nor can someone at no
 * customer, whose devices it would be one of.
 */
function canBeGivenDevice(profile: Profile): boolean {
  return (
    !profile.notAPerson &&
    !profile.deprovisionedSince &&
    !isContact(profile.linkedAccounts) &&
    profile.customers.length > 0
  );
}

/**
 * The devices the person is the primary user of (Figma IAM, 3.2, 7.2; CONTRACT.md 0.15 t6): who gave each and when,
 * Remove on each, and Add Device for one more. Null while the person is read.
 */
export function ProfileDevicesSection({
  profile: profileKey,
}: {
  profile: profileDevicesSection_profile$key | null | undefined;
}) {
  const profile = useFragment(profileDevicesSectionFragment, profileKey);
  const manageDevices = usePermissionRequirement('DEVICES_MANAGE');
  const [adding, setAdding] = useState(false);
  const systems = (profile?.linkedAccounts ?? []).filter(link => isKeptLink(link.state)).map(link => link.system);
  const rows = profile?.devices.map(device => toDeviceRow(device, systems)) ?? null;

  return (
    <section aria-label="Devices" className="flex flex-col gap-[var(--spacing-system-m)]">
      <CustomerTabHeader
        title="Devices"
        subtitle={`Devices where ${profile?.displayName ?? 'the person'} is the primary user.`}
        rightActions={
          (!profile || canBeGivenDevice(profile)) && (
            <RequirementTooltip requires={manageDevices}>
              <Button variant="outline" disabled={!profile || isUnmet(manageDevices)} onClick={() => setAdding(true)}>
                {ADD_DEVICE_LABEL}
              </Button>
            </RequirementTooltip>
          )
        }
      />
      {rows?.length === 0 ? (
        <AttentionAlert variant="info" title="No device." />
      ) : (
        <ProfileDevicesTable personId={profile?.id ?? ''} rows={rows} />
      )}
      {adding && profile && (
        <AddDeviceModal
          person={{ id: profile.id, name: profile.displayName }}
          customers={profile.customers}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}
