'use client';

import { useState } from 'react';

/**
 * The banner's two modals and its success notice: View Devices hands over to Turn On for All, and a turn-on brings the
 * success notice back. The success notice closes with its × until the page is opened again.
 */
export function useAutoUpdateBannerModals(onChanged: () => void) {
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [turnOnOpen, setTurnOnOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  return {
    devicesOpen,
    turnOnOpen,
    dismissed,
    openDevices: () => setDevicesOpen(true),
    closeDevices: () => setDevicesOpen(false),
    openTurnOn: () => setTurnOnOpen(true),
    closeTurnOn: () => setTurnOnOpen(false),
    /** From the devices modal: Turn On for All in its place. */
    devicesToTurnOn: () => {
      setDevicesOpen(false);
      setTurnOnOpen(true);
    },
    turnedOn: () => {
      setDismissed(false);
      onChanged();
    },
    dismiss: () => setDismissed(true),
  };
}

export type AutoUpdateBannerModals = ReturnType<typeof useAutoUpdateBannerModals>;
