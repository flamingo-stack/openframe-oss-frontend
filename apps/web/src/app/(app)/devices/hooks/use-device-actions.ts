'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useMutation as useRelayMutation } from 'react-relay';
import type { updateDeviceNicknameMutation as UpdateDeviceNicknameMutationType } from '@/__generated__/updateDeviceNicknameMutation.graphql';
import { DeviceStatus } from '@/generated/schema-enums';
import { updateDeviceNicknameMutation } from '@/graphql/devices/update-device-nickname-mutation';
import { apiClient } from '@/lib/api-client';
import { invalidateDeviceQueries } from '../utils/query-keys';

interface UseDeviceActionsOptions {
  onSuccess?: () => void;
}

interface DeviceTarget {
  deviceId: string;
  deviceName?: string;
}

export function useDeviceActions(options?: UseDeviceActionsOptions) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Every surface caching device data — lists (main / archive / customer tab),
  // pickers, detail views, filter facets, dashboard counters — must refresh
  // after a status mutation. The rule lives in `invalidateDeviceQueries`, next
  // to the key registry it invalidates.
  const invalidateDevices = useCallback(() => invalidateDeviceQueries(queryClient), [queryClient]);

  // Triggers a remote uninstall: the backend marks the device PENDING_DELETION
  // and the agent uninstalls itself the next time the device comes online. The
  // device stays visible in lists until the uninstall completes, then moves to
  // the archive as a read-only DELETED record — deletion is final, and bringing
  // the machine back requires a fresh agent installation.
  const { mutateAsync: scheduleUninstall, isPending: isDeleting } = useMutation({
    mutationFn: async ({ deviceId }: DeviceTarget) => {
      const response = await apiClient.post('/api/force/client/uninstall', { machineIds: [deviceId] });
      if (!response.ok) throw new Error(response.error || 'Failed to delete device');
    },
    onSuccess: (_data, { deviceId, deviceName }) => {
      toast({
        title: 'Device deletion scheduled',
        description: `OpenFrame will be uninstalled from ${deviceName || deviceId} when it comes online`,
      });
      invalidateDevices();
      options?.onSuccess?.();
    },
    onError: error => {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    },
  });

  // Marks the device DELETED now, without waiting for the uninstall a Delete scheduled. The backend stops delivering
  // that uninstall to a DELETED device, so the agent may stay installed on the machine (the dialog says so).
  const { mutateAsync: markDeleted, isPending: isForceDeleting } = useMutation({
    mutationFn: async ({ deviceId }: DeviceTarget) => {
      const response = await apiClient.patch(`/api/devices/${deviceId}`, { status: DeviceStatus.DELETED });
      if (!response.ok) throw new Error(response.error || 'Failed to force delete device');
    },
    onSuccess: (_data, { deviceId, deviceName }) => {
      toast({
        title: 'Device deleted',
        description: `${deviceName || deviceId} was force deleted. Its record stays in the archive, read-only.`,
      });
      invalidateDevices();
      options?.onSuccess?.();
    },
    onError: error => {
      toast({ title: 'Force delete failed', description: error.message, variant: 'destructive' });
    },
  });

  // The confirmation dialogs close on either outcome and act only on success, so a failure (already toasted by
  // onError) resolves to false instead of rejecting.
  const deleteDevice = (deviceId: string, deviceName?: string): Promise<boolean> =>
    scheduleUninstall({ deviceId, deviceName }).then(
      () => true,
      () => false,
    );
  const forceDeleteDevice = (deviceId: string, deviceName?: string): Promise<boolean> =>
    markDeleted({ deviceId, deviceName }).then(
      () => true,
      () => false,
    );

  const [commitUpdateNickname, isSavingNickname] =
    useRelayMutation<UpdateDeviceNicknameMutationType>(updateDeviceNicknameMutation);

  // The mutation payload updates the Relay store in place (Machine is a Node),
  // so Relay-fed lists re-render on their own; the invalidation covers the
  // react-query surfaces (detail page, whole-fleet read, counters).
  const updateNickname = useCallback(
    (deviceId: string, nickname: string): Promise<boolean> =>
      new Promise(resolve => {
        const trimmed = nickname.trim();
        commitUpdateNickname({
          variables: { machineId: deviceId, nickname: trimmed.length > 0 ? trimmed : null },
          onCompleted: () => {
            toast({
              title: 'Display name updated',
              description: trimmed.length > 0 ? trimmed : 'Display name cleared',
              variant: 'success',
            });
            invalidateDevices();
            options?.onSuccess?.();
            resolve(true);
          },
          onError: error => {
            toast({
              title: 'Update failed',
              description: error instanceof Error ? error.message : 'Failed to update display name',
              variant: 'destructive',
            });
            resolve(false);
          },
        });
      }),
    [commitUpdateNickname, toast, options, invalidateDevices],
  );

  return {
    deleteDevice,
    forceDeleteDevice,
    updateNickname,
    isDeleting,
    isForceDeleting,
    isSavingNickname,
    isProcessing: isDeleting || isForceDeleting || isSavingNickname,
  };
}
