'use client';

import { NoAutoUpdateDevicesModal } from '../no-auto-update-devices-modal';
import { TurnOnForAllModal } from '../turn-on-for-all-modal';
import type { AutoUpdateModalsState } from './use-auto-update-modals';

interface AutoUpdateModalsProps {
  state: AutoUpdateModalsState;
  organizationIds: readonly string[];
}

/** The devices with no auto-update and Turn On for All, one pair per page. */
export function AutoUpdateModals({ state, organizationIds }: AutoUpdateModalsProps) {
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
