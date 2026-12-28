'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { graphql } from 'react-relay';
import type { useMdmTabBannerQuery as UseMdmTabBannerQueryType } from '@/__generated__/useMdmTabBannerQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { formatDateTime } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { useDeviceConfirmationDialogs } from '../../hooks/use-device-confirmation-dialogs';
import type { Device } from '../../types/device.types';
import { getDeviceActionAvailability } from '../../utils/device-action-utils';
import type { MdmDialogKind } from '../utils/mdm-presentation';
import { type MdmBannerAction, mdmTabBanner } from '../utils/mdm-tab-banner';
import { readMdmTabBanner } from '../utils/mdm-tab-banner-fields';
import { useLastKnown } from './use-last-known';
import { useMdmDialogs } from './use-mdm-dialogs';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useMdmTabBannerQuery = graphql`
  query useMdmTabBannerQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      ...mdmTabBannerFields_machine
    }
  }
`;

function BannerButton({
  device,
  action: { kind, label },
  open,
}: {
  device: Device;
  action: { kind: MdmBannerAction; label: string };
  open: (kind: MdmDialogKind) => void;
}) {
  // RBAC: every banner action (Try Again, How to Unlock, Delete Device) needs Manage on Devices.
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  if (kind === 'DELETE') return <DeleteDeviceButton device={device} label={label} requires={requires} />;
  return (
    <RequirementTooltip requires={requires}>
      <Button type="button" variant="outline" onClick={() => open(kind)} disabled={isUnmet(requires)}>
        {label}
      </Button>
    </RequirementTooltip>
  );
}

/** Delete Device on a wiped PC's banner, as the header's: the device then waits in the Trash, so the page leaves it. */
function DeleteDeviceButton({
  device,
  label,
  requires,
}: {
  device: Device;
  label: string;
  requires: ActionRequirement;
}) {
  const router = useRouter();
  const { openDelete, dialogs } = useDeviceConfirmationDialogs(device, {
    onDeleted: () => router.push(routes.devices.list),
  });
  return (
    <>
      <RequirementTooltip requires={requires}>
        <Button type="button" variant="outline" onClick={openDelete} disabled={isUnmet(requires)}>
          {label}
        </Button>
      </RequirementTooltip>
      {dialogs}
    </>
  );
}

export interface MdmTabBannerState {
  /** Windows MDM is on (`windows-mdm`) and the banner is read for this device. */
  readonly enabled: boolean;
  /** The `windows-mdm` flag or, enabled, the banner's first answer has not landed. */
  readonly loading: boolean;
  readonly banner: ReactNode;
  /** The PC's last check-in as read with the banner's status; null while it is not read. */
  readonly lastCheckInAt: Instant | null;
  /** Why the PC's enrollment failed, as Windows put it; null without an answer or a reason. */
  readonly enrollmentError: string | null;
  /** Reads the banner again, for the tab's auto-refresh; null while it is not read. */
  readonly refetch: (() => Promise<void>) | null;
  readonly dialogs: ReactNode;
}

/**
 * The MDM tab's banner for a lock or wipe, sent, in force or refused, read apart from the tab (`windows-mdm`): every
 * MDM selection is an operation of its own (`src/lib/feature-flags.ts`). Asked on every mount, because a PC's lock
 * moves on its own as it checks in; the last answer is drawn meanwhile, so switching back to the tab does not push it
 * down. `active` is false where the tab draws an empty state.
 */
export function useMdmTabBanner(device: Device, active: boolean): MdmTabBannerState {
  const gate = useWindowsMdmGate();
  const { machineId } = device;
  const { open, dialogs } = useMdmDialogs(device);
  const wanted = active && machineId !== '';
  const enabled = gate === 'on' && wanted;
  const { data, isLoading, refetch } = useNonSuspendingQuery<UseMdmTabBannerQueryType>(
    useMdmTabBannerQuery,
    { machineId, list: true },
    enabled,
    'store-and-network',
  );

  const read = enabled && data.device ? readMdmTabBanner(data.device) : null;
  // The answer for the device asked: a late one for the page's previous device is never drawn here.
  const answer = read?.machineId === machineId && read.source ? (data.device ?? null) : null;
  const known = useLastKnown(machineId, answer);
  const current = enabled && known ? readMdmTabBanner(known) : null;
  const source = current?.source ?? null;
  const banner =
    source &&
    mdmTabBanner(source, {
      deviceName: getDeviceName(device) || 'This device',
      canDelete: getDeviceActionAvailability(device).deleteEnabled,
      formatTime: formatDateTime,
    });

  return {
    enabled,
    loading: (gate === 'loading' && wanted) || (enabled && isLoading),
    banner: banner && (
      <AttentionAlert
        variant={banner.variant}
        title={banner.title}
        description={banner.description}
        action={banner.action && <BannerButton device={device} action={banner.action} open={open} />}
      />
    ),
    lastCheckInAt: current?.lastCheckInAt ?? null,
    enrollmentError: source?.enrollmentError ?? null,
    refetch: enabled ? refetch : null,
    dialogs,
  };
}
