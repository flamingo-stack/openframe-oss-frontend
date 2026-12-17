'use client';

import { NoAutoUpdateDevicesModal } from '../no-auto-update-devices-modal';
import { TurnOnForAllModal } from '../turn-on-for-all-modal';
import type { AutoUpdateBannerModals as ModalsState } from './use-auto-update-banner-modals';

interface AutoUpdateBannerModalsProps {
  state: ModalsState;
  organizationIds: readonly string[];
}

/** View Devices and Turn On for All, opened from the banner's buttons. */
export function AutoUpdateBannerModals({ state, organizationIds }: AutoUpdateBannerModalsProps) {
  return (
    <>
      <NoAutoUpdateDevicesModal
        isOpen={state.devicesOpen}
        onClose={state.closeDevices}
        organizationIds={organizationIds}
        onTurnOn={state.devicesToTurnOn}
      />
      <TurnOnForAllModal
        isOpen={state.turnOnOpen}
        onClose={state.closeTurnOn}
        organizationIds={organizationIds}
        onTurnedOn={state.turnedOn}
      />
    </>
  );
}
