'use client';

import { MonitorIcon, Refresh02VrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionsMenuItem, ActionsMenuDropdown } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { isProfileRetryAvailable } from './profile-contract';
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

export function ProfileDeviceRowActions({ row }: { row: ProfileResultRow }) {
  const router = useRouter();
  const retry = useRetryProfileItem(row);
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
          ],
        },
      ]}
    />
  );
}

/** A profile's menu on its device's own MDM tab (Figma 6311:310751): Retry Profile only, so only on a failed one. */
export function MachineProfileRowActions({ row }: { row: ProfileResultRow }) {
  const retry = useRetryProfileItem(row);
  return retry ? <ActionsMenuDropdown groups={[{ items: [retry] }]} /> : null;
}
