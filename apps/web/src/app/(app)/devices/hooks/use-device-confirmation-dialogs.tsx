'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ReactNode, useCallback, useState } from 'react';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { MdmDeletionWarning } from '../mdm/components/mdm-deletion-warning';
import type { Device } from '../types/device.types';
import { getDeviceActionAvailability } from '../utils/device-action-utils';
import { useDeviceActions } from './use-device-actions';
import { useRebootDevice } from './use-reboot-device';

interface UseDeviceConfirmationDialogsOptions {
  onDeleted?: () => void;
  onForceDeleted?: () => void;
  onRebooted?: () => void;
}

interface UseDeviceConfirmationDialogsResult {
  openDelete: () => void;
  openForceDelete: () => void;
  openReboot: () => void;
  dialogs: ReactNode;
  isDeleting: boolean;
  isForceDeleting: boolean;
  isRebooting: boolean;
}

export function useDeviceConfirmationDialogs(
  device: Device | null | undefined,
  { onDeleted, onForceDeleted, onRebooted }: UseDeviceConfirmationDialogsOptions = {},
): UseDeviceConfirmationDialogsResult {
  const { deleteDevice, forceDeleteDevice, isDeleting, isForceDeleting } = useDeviceActions();
  const { rebootDevice, isRebooting } = useRebootDevice();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showForceDeleteConfirm, setShowForceDeleteConfirm] = useState(false);
  const [showRebootConfirm, setShowRebootConfirm] = useState(false);

  const deviceName = getDeviceName(device) || 'this device';
  const deviceId = device?.machineId || device?.id || '';

  const openDelete = useCallback(() => setShowDeleteConfirm(true), []);
  const openForceDelete = () => setShowForceDeleteConfirm(true);
  const openReboot = useCallback(() => setShowRebootConfirm(true), []);

  const handleDelete = useCallback(async () => {
    if (!device) return;
    const success = await deleteDevice(deviceId, deviceName);
    setShowDeleteConfirm(false);
    if (success) onDeleted?.();
  }, [deleteDevice, deviceId, deviceName, device, onDeleted]);

  const handleForceDelete = async () => {
    if (!device) return;
    const success = await forceDeleteDevice(deviceId, deviceName);
    setShowForceDeleteConfirm(false);
    if (success) onForceDeleted?.();
  };

  const handleReboot = useCallback(async () => {
    const meshcentralAgentId = device ? getDeviceActionAvailability(device).meshcentralAgentId : undefined;
    if (!meshcentralAgentId) return;
    const success = await rebootDevice(meshcentralAgentId, deviceName);
    setShowRebootConfirm(false);
    if (success) onRebooted?.();
  }, [device, deviceName, rebootDevice, onRebooted]);

  const dialogs = (
    <>
      <ConfirmDialog
        open={showRebootConfirm}
        onOpenChange={setShowRebootConfirm}
        title="Reboot Device"
        description={
          <>
            Are you sure you want to reboot <span className="font-medium text-ods-accent">{deviceName}</span>? The
            device will be temporarily unavailable while it restarts.
          </>
        }
        confirmLabel="Reboot Device"
        variant="warning"
        isPending={isRebooting}
        onConfirm={handleReboot}
      />

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete Device"
        description={
          <>
            <span className="font-medium text-ods-accent">{deviceName}</span> moves to Trash, and OpenFrame uninstalls
            its agent the next time the device comes online. To manage it again later, install OpenFrame on it again.
          </>
        }
        extraContent={device && <MdmDeletionWarning key={device.machineId} device={device} deletion="DELETE" />}
        confirmLabel="Delete Device"
        variant="destructive"
        isPending={isDeleting}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={showForceDeleteConfirm}
        onOpenChange={setShowForceDeleteConfirm}
        title="Force Delete Device"
        description={
          <>
            <span className="font-medium text-ods-accent">{deviceName}</span> is deleted now, without waiting for its
            agent to confirm the uninstall. If the device comes online later, the agent uninstalls itself. The record
            stays in Trash, read-only.
          </>
        }
        extraContent={device && <MdmDeletionWarning key={device.machineId} device={device} deletion="FORCE_DELETE" />}
        confirmLabel="Force Delete"
        variant="destructive"
        isPending={isForceDeleting}
        onConfirm={handleForceDelete}
      />
    </>
  );

  return {
    openDelete,
    openForceDelete,
    openReboot,
    dialogs,
    isDeleting,
    isForceDeleting,
    isRebooting,
  };
}
