'use client';

import { useState } from 'react';

/**
 * The two auto-update modals of a page: the devices with no auto-update, and Turn On for All. The devices modal hands
 * over to Turn On for All; a turn-on lets the page read its counts again.
 */
export function useAutoUpdateModals(onChanged: () => void) {
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [turnOnOpen, setTurnOnOpen] = useState(false);

  return {
    devicesOpen,
    turnOnOpen,
    openDevices: () => setDevicesOpen(true),
    closeDevices: () => setDevicesOpen(false),
    openTurnOn: () => setTurnOnOpen(true),
    closeTurnOn: () => setTurnOnOpen(false),
    /** From the devices modal: Turn On for All in its place. */
    devicesToTurnOn: () => {
      setDevicesOpen(false);
      setTurnOnOpen(true);
    },
    turnedOn: onChanged,
  };
}

export type AutoUpdateModalsState = ReturnType<typeof useAutoUpdateModals>;
