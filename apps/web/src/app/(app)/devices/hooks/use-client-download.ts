import { useCallback, useState, useSyncExternalStore } from 'react';
import { assetsDownloadBase, newDownloadMachineId } from '../utils/device-command-utils';

/** Nothing here changes mid-session: the tenant host and the origin are both fixed. */
function subscribe(): () => void {
  return () => {};
}

/** Server snapshot of the download base: the prerender has no `window`, then hydration corrects it. */
function getServerDownloadBaseSnapshot(): string {
  return '';
}

/**
 * Whether this render is on the hydrated client. The machine id is random, so
 * the prerender and the client cannot agree on it; the header value is held
 * back until hydration the same way the download base holds back its
 * `window`-dependent answer.
 */
function getClientHydratedSnapshot(): boolean {
  return true;
}

function getServerHydratedSnapshot(): boolean {
  return false;
}

/**
 * Where a copied command downloads the OpenFrame client from, and the
 * `x-machine-id` it sends: what every command with a download step needs
 * (install, doctor).
 *
 * - `downloadBaseUrl`: the tenant gateway (`assetsDownloadBase`), read through
 *   the store so the prerender's '' carries through hydration and is corrected
 *   right after.
 * - `machineId`: random, fresh per mount, and '' until hydration. State rather
 *   than a value computed in render: it survives re-renders unchanged until the
 *   page calls `rotateMachineId`, which it does after every copy, so two
 *   devices set up from one open tab do not download under the same id.
 */
export function useClientDownload() {
  const downloadBaseUrl = useSyncExternalStore(subscribe, assetsDownloadBase, getServerDownloadBaseSnapshot);
  const hydrated = useSyncExternalStore(subscribe, getClientHydratedSnapshot, getServerHydratedSnapshot);
  const [machineId, setMachineId] = useState(newDownloadMachineId);
  // Stable on purpose: pages list it in their own callbacks' dependencies.
  const rotateMachineId = useCallback(() => setMachineId(newDownloadMachineId()), []);

  return { downloadBaseUrl, machineId: hydrated ? machineId : '', rotateMachineId };
}
