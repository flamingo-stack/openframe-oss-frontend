'use client';

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'openframe:devices-directory-columns-v1';

const subscribeToNothing = () => () => undefined;
const onServer = () => false;

function readShownLast(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Whether this browser's last device list had the USER and SOURCES columns, so the loading table has the columns the
 * loaded one is about to show. Whether a tenant has them is known only once its synced connections are counted, and
 * the answer rarely changes (the ticket board remembers its lanes the same way). A first visit answers `false`.
 * A guess for drawing only: no query and no filter reads it.
 */
export function useDirectoryColumnsShownLast(): boolean {
  return useSyncExternalStore(subscribeToNothing, readShownLast, onServer);
}

export function rememberDirectoryColumns(shown: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(shown));
  } catch {
    // Storage blocked or full: the next loading table starts without the two columns.
  }
}
