'use client';

import { MonitorIcon, Refresh02VrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ActionsMenuDropdown } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { isProfileRetryAvailable } from './profile-contract';
import type { ProfileResultRow } from './profile-result-row';
import { useRetryProfile } from './use-profile-mutations';

const MENU_ICON = 'size-6 text-ods-text-secondary';

export function ProfileDeviceRowActions({ row }: { row: ProfileResultRow }) {
  const router = useRouter();
  const retry = useRetryProfile();
  const { toast } = useToast();
  const { profileId, machineId, status } = row;

  async function retryProfile(id: string) {
    try {
      await retry.commit({ profileId: id, machineId });
      toast({ title: 'Profile retry requested', variant: 'success' });
    } catch (error) {
      toast({ title: 'Could not retry the profile', description: getRelayErrorMessage(error), variant: 'destructive' });
    }
  }

  return (
    <ActionsMenuDropdown
      groups={[
        {
          items: [
            ...(profileId && isProfileRetryAvailable(status, profileId)
              ? [
                  {
                    id: 'retry',
                    label: 'Retry Profile',
                    icon: <Refresh02VrIcon className={MENU_ICON} />,
                    disabled: retry.isPending,
                    onClick: () => void retryProfile(profileId),
                  },
                ]
              : []),
            {
              id: 'open-device',
              label: 'Open Device',
              icon: <MonitorIcon className={MENU_ICON} />,
              onClick: () => router.push(routes.devices.details(machineId)),
            },
          ],
        },
      ]}
    />
  );
}
