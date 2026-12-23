'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  profileDevicesBlock_profile$data,
  profileDevicesBlock_profile$key,
} from '@/__generated__/profileDevicesBlock_profile.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { howItBecameTheirs, machineName, machineUseTag } from '../../utils/primary-user-presentation';
import { DETAIL_CARD_CLASSES, DetailCell } from '../user-detail/detail-card';
import { ChangeDeviceModal, type CurrentDevice, type DeviceCustomer } from './change-device-modal';
import { usePrimaryUserDevice } from './use-primary-user-device';

/**
 * The person's devices (17tkuw6e7w4; CONTRACT.md 0.15 t6, "Devices block"; prototype tab 2, Accounts and devices):
 * each device the person is the primary user of, how it became theirs, and Change (one of the customer's spare devices,
 * or clear). A person can be the primary user of several devices (F136): Add Device gives one more.
 *
 * TODO(FE question #6, PM and design): whether the older Figma "openframe - users" (a Users tab and a PRIMARY badge on
 * the device page) is still valid. Unanswered; this follows prototype tabs 2 and 9, as 17tkuw6e7w3 did.
 */
const profileDevicesBlockFragment = graphql`
  fragment profileDevicesBlock_profile on Profile {
    id
    displayName
    notAPerson
    deprovisionedSince
    customers {
      organizationId
      name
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
        use
        organization {
          organizationId
          name
        }
      }
    }
  }
`;

type Profile = profileDevicesBlock_profile$data;
type ProfileDevice = Profile['devices'][number];

/** The customers the dialog asks, the device's own first: its spares are the ones that can replace it. */
function customersFor(profile: Profile, device: ProfileDevice | null): DeviceCustomer[] {
  const customers = profile.customers.map(({ organizationId, name }) => ({ organizationId, name }));
  const own = device?.machine.organization;
  if (!own) return customers;
  return [
    { organizationId: own.organizationId, name: own.name },
    ...customers.filter(customer => customer.organizationId !== own.organizationId),
  ];
}

function DeviceCard({
  device,
  onChange,
  requires,
}: {
  device: ProfileDevice;
  onChange: () => void;
  /** What Change needs (Manage on Devices, RBAC): unmet, it is drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  const name = machineName(device.machine);
  const tag = machineUseTag(device.machine.use);
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <div className="flex min-w-0 items-center justify-between gap-[var(--spacing-system-s)]">
        <h3 className="flex min-w-0 flex-1 items-center justify-between gap-[var(--spacing-system-s)] text-h5">
          <Link
            href={routes.devices.details(device.machine.machineId)}
            className="min-w-0 truncate text-ods-accent underline hover:opacity-80"
          >
            {name}
          </Link>
          <Tag label={tag.label} variant={tag.variant} />
        </h3>
        <RequirementTooltip requires={requires}>
          <Button
            variant="outline"
            size="small"
            onClick={onChange}
            disabled={isUnmet(requires)}
            aria-label={`Change ${name}`}
          >
            Change
          </Button>
        </RequirementTooltip>
      </div>
      <div className={DETAIL_CARD_CLASSES}>
        <DetailCell>
          <InfoCell label="Customer" value={device.machine.organization?.name ?? null} />
        </DetailCell>
        <DetailCell className="content-lg:col-span-3">
          <InfoCell label="How it became theirs" value={howItBecameTheirs(device.source, device.setBy, device.setAt)} />
        </DetailCell>
      </div>
    </section>
  );
}

/** A Deprovisioned person or one marked Not a person cannot be given a device (PRIMARY_USER_NOT_ELIGIBLE). */
function canBeGivenDevice(profile: Profile): boolean {
  return !profile.notAPerson && !profile.deprovisionedSince;
}

export function ProfileDevicesBlock({ profile: profileKey }: { profile: profileDevicesBlock_profile$key }) {
  const profile = useFragment(profileDevicesBlockFragment, profileKey);
  // The dialog: undefined while closed, null to add a device, the device to change it.
  const [editing, setEditing] = useState<ProfileDevice | null | undefined>(undefined);
  const close = () => setEditing(undefined);
  const person = { id: profile.id, name: profile.displayName };
  const { change, changing } = usePrimaryUserDevice(person, { onDone: close });
  // The primary user is the device's (`setMachinePrimaryUser`, Manage on Devices, RBAC), as on the device pages.
  const manageDevices = usePermissionRequirement('DEVICES_MANAGE');
  const current: CurrentDevice | null = editing
    ? { machineId: editing.machine.machineId, name: machineName(editing.machine) }
    : null;
  const addDevice = canBeGivenDevice(profile) && (
    <RequirementTooltip requires={manageDevices}>
      <Button
        variant="outline"
        size="small"
        leftIcon={<PlusCircleIcon />}
        disabled={isUnmet(manageDevices)}
        onClick={() => setEditing(null)}
      >
        Add Device
      </Button>
    </RequirementTooltip>
  );

  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]" aria-label="Devices">
      <div className="flex min-w-0 items-center justify-between gap-[var(--spacing-system-s)]">
        <h3 className="text-ods-text-primary text-h3">Devices</h3>
        {addDevice}
      </div>
      {profile.devices.length === 0 ? (
        // The contract's empty copy, "No device" (CONTRACT.md 0.15 §2), in the block's card: the tab goes on below it.
        <div className={DETAIL_CARD_CLASSES}>
          <DetailCell className="col-span-2 content-lg:col-span-4">
            <InfoCell label="No device" value={`${profile.displayName} is not the primary user of any device.`} />
          </DetailCell>
        </div>
      ) : (
        profile.devices.map(device => (
          <DeviceCard
            key={device.machine.id}
            device={device}
            onChange={() => setEditing(device)}
            requires={manageDevices}
          />
        ))
      )}
      {editing !== undefined && (
        <ChangeDeviceModal
          person={person}
          current={current}
          customers={customersFor(profile, editing)}
          busy={changing}
          onChange={change}
          onClose={close}
        />
      )}
    </section>
  );
}
