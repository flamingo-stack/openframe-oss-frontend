'use client';

import {
  AlertTriangleIcon,
  MonitorIcon,
  Refresh02VrIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionsMenuItem, ActionsMenuDropdown } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { MdmProfileStatus } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { isProfileRetryAvailable, profileIncidentHref } from './profile-contract';
import type { ProfileResultRow } from './profile-result-row';
import { useRetryProfile } from './use-profile-mutations';

const MENU_ICON = 'size-6 text-ods-text-secondary';

/** Retry Profile on a failed profile, disabled with the reason without Manage on Devices; null on every other row. */
function useRetryProfileItem({ profileId, machineId, status }: ProfileResultRow): ActionsMenuItem | null {
  const retry = useRetryProfile();
  const { toast } = useToast();
  const requires = usePermissionRequirement('DEVICES_MANAGE');

  async function retryProfile(id: string) {
    try {
      await retry.commit(id, machineId);
      toast({ title: 'Profile retry requested', variant: 'success' });
    } catch (error) {
      toast({ title: 'Could not retry the profile', description: getRelayErrorMessage(error), variant: 'destructive' });
    }
  }

  if (!profileId || !isProfileRetryAvailable(status, profileId)) return null;
  return {
    id: 'retry',
    label: 'Retry Profile',
    icon: <Refresh02VrIcon className={MENU_ICON} />,
    disabled: retry.isPending,
    requires,
    onClick: () => void retryProfile(profileId),
  };
}

/** Open Incident on a row that has one, where its Incident cell leads; null on every other row. */
function useOpenIncidentItem({ incidentId }: ProfileResultRow): ActionsMenuItem | null {
  const router = useRouter();
  if (!incidentId) return null;
  return {
    id: 'open-incident',
    label: 'Open Incident',
    icon: <AlertTriangleIcon className={MENU_ICON} />,
    onClick: () => router.push(profileIncidentHref(incidentId)),
  };
}

export function ProfileDeviceRowActions({ row }: { row: ProfileResultRow }) {
  const router = useRouter();
  const retry = useRetryProfileItem(row);
  const incident = useOpenIncidentItem(row);
  return (
    <ActionsMenuDropdown
      groups={[
        {
          items: [
            ...(retry ? [retry] : []),
            {
              id: 'open-device',
              label: 'Open Device',
              icon: <MonitorIcon className={MENU_ICON} />,
              onClick: () => router.push(routes.devices.details(row.machineId)),
            },
            ...(incident ? [incident] : []),
          ],
        },
      ]}
    />
  );
}

/**
 * A failed profile's menu on its device's own MDM tab (Figma 6311:310751): Retry Profile and Open Incident. No frame
 * says what the menu of a profile that did not fail holds, so it has none.
 */
export function MachineProfileRowActions({ row }: { row: ProfileResultRow }) {
  const retry = useRetryProfileItem(row);
  const incident = useOpenIncidentItem(row);
  if (row.status !== MdmProfileStatus.FAILED) return null;
  const items = [retry, incident].filter(item => item !== null);
  return items.length ? <ActionsMenuDropdown groups={[{ items }]} /> : null;
}
