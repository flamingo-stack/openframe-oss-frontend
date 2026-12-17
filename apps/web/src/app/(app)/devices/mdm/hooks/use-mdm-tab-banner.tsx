'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { Fragment, type ReactNode, useState } from 'react';
import { graphql } from 'react-relay';
import type { useMdmTabBannerQuery as UseMdmTabBannerQueryType } from '@/__generated__/useMdmTabBannerQuery.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { MdmDeviceAction } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { useDeviceConfirmationDialogs } from '../../hooks/use-device-confirmation-dialogs';
import type { Device } from '../../types/device.types';
import { getDeviceActionAvailability } from '../../utils/device-action-utils';
import { LockDeviceDialog } from '../components/lock-device-dialog';
import { UnlockDeviceDialog } from '../components/unlock-device-dialog';
import { WipeDeviceDialog } from '../components/wipe-device-dialog';
import { type MdmBannerAction, mdmTabBanner } from '../utils/mdm-tab-banner';
import { readMdmTabBanner } from '../utils/mdm-tab-banner-fields';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useMdmTabBannerQuery = graphql`
  query useMdmTabBannerQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      ...mdmTabBannerFields_machine
    }
  }
`;

type DialogKind = Exclude<MdmBannerAction, 'DELETE'>;

function BannerButton({
  device,
  action: { kind, label },
  open,
}: {
  device: Device;
  action: { kind: MdmBannerAction; label: string };
  open: (kind: DialogKind) => void;
}) {
  if (kind === 'DELETE') return <DeleteDeviceButton device={device} label={label} />;
  return (
    <Button type="button" variant="outline" onClick={() => open(kind)}>
      {label}
    </Button>
  );
}

/** Delete Device on a wiped PC's banner, as the header's: the device then waits in the Trash, so the page leaves it. */
function DeleteDeviceButton({ device, label }: { device: Device; label: string }) {
  const router = useRouter();
  const { openDelete, dialogs } = useDeviceConfirmationDialogs(device, {
    onDeleted: () => router.push(routes.devices.list),
  });
  return (
    <>
      <Button type="button" variant="outline" onClick={openDelete}>
        {label}
      </Button>
      {dialogs}
    </>
  );
}

export interface MdmTabBannerState {
  /** Windows MDM is on (`windows-mdm`) and the banner is read for this device. */
  readonly enabled: boolean;
  /** Enabled, and its first answer has not landed. */
  readonly loading: boolean;
  readonly banner: ReactNode;
  /** Why the PC's enrollment failed, as Windows put it; null without an answer or a reason. */
  readonly enrollmentError: string | null;
  /** Reads the banner again, for the tab's auto-refresh; null while it is not read. */
  readonly refetch: (() => Promise<void>) | null;
  readonly dialogs: ReactNode;
}

/**
 * The MDM tab's banner for a lock or wipe, sent, in force or refused, read apart from the tab (`windows-mdm`): every
 * MDM selection is an operation of its own (`src/lib/feature-flags.ts`). Asked on every mount, not taken from the
 * store, because a PC's lock moves on its own as it checks in. `active` is false where the tab draws an empty state.
 */
export function useMdmTabBanner(device: Device, active: boolean): MdmTabBannerState {
  const gate = useWindowsMdmGate();
  const [openDialog, setOpenDialog] = useState<{ kind: DialogKind; machineId: string } | null>(null);

  const { machineId } = device;
  if (openDialog && openDialog.machineId !== machineId) setOpenDialog(null);
  const enabled = gate === 'on' && active && machineId !== '';
  const variables = { machineId, list: true };
  const { data, isLoading } = useNonSuspendingQuery<UseMdmTabBannerQueryType>(
    useMdmTabBannerQuery,
    variables,
    enabled,
    'network-only',
  );
  const refetch = useRefetchPage<UseMdmTabBannerQueryType>(useMdmTabBannerQuery, variables);

  const name = getDeviceName(device) || 'This device';
  const read = enabled && data.device ? readMdmTabBanner(data.device) : null;
  // The answer for the device asked: a late one for the page's previous device is never drawn here.
  const source = read?.machineId === machineId ? read.source : null;
  const banner =
    source &&
    mdmTabBanner(source, {
      deviceName: name,
      canDelete: getDeviceActionAvailability(device).deleteEnabled,
      formatTime: formatDateTime,
    });
  const closeOf = (kind: DialogKind) => () =>
    setOpenDialog(open => (open?.kind === kind && open.machineId === machineId ? null : open));

  return {
    enabled,
    loading: enabled && isLoading,
    banner: banner && (
      <AttentionAlert
        variant={banner.variant}
        title={banner.title}
        description={banner.description}
        action={
          banner.action && (
            <BannerButton device={device} action={banner.action} open={kind => setOpenDialog({ kind, machineId })} />
          )
        }
      />
    ),
    enrollmentError: source?.enrollmentError ?? null,
    refetch: enabled ? refetch : null,
    // Keyed by device: a dialog's own state (a typed name, a send in flight) never carries over to the next device.
    dialogs: (
      <Fragment key={machineId}>
        <UnlockDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.UNLOCK}
          onClose={closeOf(MdmDeviceAction.UNLOCK)}
          machineId={machineId}
          name={name}
        />
        <LockDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.LOCK}
          onClose={closeOf(MdmDeviceAction.LOCK)}
          device={device}
          name={name}
        />
        <WipeDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.WIPE}
          onClose={closeOf(MdmDeviceAction.WIPE)}
          machineId={machineId}
          name={name}
        />
      </Fragment>
    ),
  };
}
