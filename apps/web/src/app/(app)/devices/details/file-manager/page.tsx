'use client';

import { Button, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { DeviceMissingPage } from '@/app/(app)/devices/components/device-missing-page';
import { FileManagerContainer } from '@/app/(app)/devices/details/file-manager/components/file-manager-container';
import { useDeviceLevels } from '@/app/(app)/devices/hooks/use-device-column-parents';
import { useDeviceDetails } from '@/app/(app)/devices/hooks/use-device-details';
import { getToolConnection } from '@/app/(app)/devices/utils/device-action-utils';
import { getMeshCentralBlockedCopy, getToolConnectionState } from '@/app/(app)/devices/utils/tool-connection-status';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';

// Horizontal padding only — `PageLayout`'s `TitleBlock` already supplies the
// top padding (`pt-[var(--spacing-system-l)]` = 16/24px, matching the former pt-4/content-md:pt-6).
const PAGE_PADDING = 'px-4 content-md:px-6';

export default function FileManagerPage() {
  const deviceId = useSearchParams().get('id') ?? '';
  const handleBack = useSafeBack(routes.devices.details(deviceId));

  // In a loading scope it is not known yet whether this person may open the page (`RemoteToolsGate`): the device counts
  // as still read, so nothing connects, however soon it answers.
  const waiting = useLoadingScope();
  const { deviceDetails, isLoading: isDeviceLoading, error, missing } = useDeviceDetails(deviceId, { polling: false });
  const isLoading = waiting || isDeviceLoading;

  const meshcentralConnection = getToolConnection(deviceDetails?.toolConnections, 'MESHCENTRAL');
  const meshcentralState = getToolConnectionState(meshcentralConnection);
  const meshcentralAgentId = !waiting && meshcentralState === 'live' ? meshcentralConnection?.agentToolId : undefined;

  // Keep this device as the Mingo "open view" while on the file-manager surface
  // (the parent detail page unmounted on navigation, clearing its own openView).
  // Above the early returns so hook order stays stable.
  useTrackOpenView(
    deviceDetails
      ? {
          type: OPENFRAME_RECORD_KIND.DEVICE,
          id: deviceId,
          label: getDeviceName(deviceDetails) || deviceId,
        }
      : null,
    { loading: isLoading },
  );
  // The header's breadcrumbs, over every state below: Devices / [<customer> /] <device> / File Manager.
  useColumnParents(useDeviceLevels(deviceId, deviceDetails, isLoading));

  if (!isLoading && missing) return <DeviceMissingPage title="File Manager" />;

  if (!isLoading && error) {
    return (
      <PageLayout
        title="File Manager"
        className={`${PAGE_PADDING} h-full`}
        contentClassName="flex min-h-0 flex-col overflow-hidden"
        backButton={{ label: 'Back', onClick: handleBack }}
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="text-ods-error text-h4">Error: {error}</div>
          <Button variant="outline" onClick={handleBack}>
            Return to Device Details
          </Button>
        </div>
      </PageLayout>
    );
  }

  if (!isLoading && !meshcentralAgentId) {
    return (
      <PageLayout
        title="File Manager"
        className={`${PAGE_PADDING} h-full`}
        contentClassName="flex min-h-0 flex-col overflow-hidden"
        backButton={{ label: 'Back', onClick: handleBack }}
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="text-ods-error text-h4">
            {getMeshCentralBlockedCopy(meshcentralState, 'File manager').title}
          </div>
          <p className="text-ods-text-secondary">
            {getMeshCentralBlockedCopy(meshcentralState, 'File manager').description}
          </p>
          <Button variant="outline" onClick={handleBack}>
            Return to Device Details
          </Button>
        </div>
      </PageLayout>
    );
  }

  const deviceName = getDeviceName(deviceDetails);

  // No approval gate here: the approval flow covers remote screen sessions
  // only; the file manager keeps its legacy auto-start. While the device is read the page draws itself in a loading
  // scope: the subtitle (the device's name) its bar, the file manager its loading state; with no agent id yet the
  // container opens no connection, and it is the same tree once the device answers.
  return (
    <LoadingWhen loading={isLoading}>
      <FileManagerContainer
        deviceId={deviceId}
        meshcentralAgentId={meshcentralAgentId ?? ''}
        deviceName={deviceName}
        className={PAGE_PADDING}
      />
    </LoadingWhen>
  );
}
