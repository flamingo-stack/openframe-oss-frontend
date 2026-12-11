'use client';

import { Fragment, type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { usePageFallback } from '@/app/components/page-fallback-context';
import { FAIL_OPEN_AFTER_MS, useFailOpen } from '@/app/hooks/use-fail-open';
import { useFeatureFlagsReady } from '@/app/hooks/use-feature-flag';
import { resolveManagedStatusSupport } from '@/lib/device-status-probe';
import {
  isManagedStatusSupported,
  isManagedStatusSupportKnown,
  readStoredManagedStatusSupport,
  setManagedStatusSupported,
} from '@/lib/device-status-support';

/**
 * How long the page waits for the backend's answer before it goes on without MANAGED: as long as it waits for the
 * flags. The probe waits for the session and the subscription check before it is sent, and a page that went on at 3 s
 * asked a backend whose devices are all MANAGED for none of them: "No devices connected" (CU-17tkuw6e5x4). The shell
 * draws its loader meanwhile (`PageSlot`).
 */
const PROBE_TIMEOUT_MS = FAIL_OPEN_AFTER_MS;

const listeners = new Set<() => void>();

/** One probe per tab, however often the gate mounts (Strict Mode mounts it twice). */
let probe: Promise<boolean> | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function announce(): void {
  for (const listener of listeners) listener();
}

/** Known in this tab: answered already, or stored by an earlier load of the tab (then taken over at once). */
function isKnown(): boolean {
  if (isManagedStatusSupportKnown()) return true;
  const stored = readStoredManagedStatusSupport();
  if (stored === null) return false;
  setManagedStatusSupported(stored);
  return true;
}

/** The server cannot read the tab's storage: it renders the waiting state, and hydration starts from it too. */
function isKnownOnServer(): boolean {
  return false;
}

function isManagedOnServer(): boolean {
  return false;
}

/**
 * Whether a device query can be built yet: the tab knows if the backend's device status enum has MANAGED (a filter
 * built before it never sends MANAGED, `toRelayDeviceFilter`), and the flags that pick the status display have
 * answered or been waited for long enough. The gate holds the page on it; what renders above the gate and asks for
 * devices waits for it too.
 *
 * @param waiter who waits, as the fail-open warning names it.
 */
export function useDeviceStatusReady(waiter: string): boolean {
  const known = useSyncExternalStore(subscribe, isKnown, isKnownOnServer);
  // `FeatureFlagsLoader` marks the flags loaded on a failed query too, but it asks only once the session has resolved
  // with a user: a session that never resolves never asks, and the page sat on its skeleton for good
  // (CU-17tkuw69v8q). Bounded like the chrome's own wait; the shell shows the session screen by then anyway.
  const flagsWaiting = useFailOpen(!useFeatureFlagsReady(), FAIL_OPEN_AFTER_MS, `feature flags (${waiter})`);
  return known && !flagsWaiting;
}

/**
 * Whether the backend's device status enum has MANAGED, as a React value: false until the answer is in, and it changes
 * when a probe answers after the page went on without it. A device filter built above the gate takes it as an input
 * (`toRelayDeviceFilter(filter, managed)`), so a memo over the filter is rebuilt when it changes; below the gate the
 * page is remounted instead.
 */
export function useManagedStatusSupported(): boolean {
  return useSyncExternalStore(subscribe, isManagedStatusSupported, isManagedOnServer);
}

/**
 * Holds the page until the flags have answered, or `FAIL_OPEN_AFTER_MS` has passed (the device status look,
 * `DeviceStatusDisplayFromFlag`, is one), and the app knows whether the backend's device status enum has MANAGED
 * (`device-status-support.ts`), so the first device query a page builds already sends the right statuses. Asked
 * once per tab (a reload in the tab reuses the answer); the shell around the page renders meanwhile.
 *
 * Once ready it stays ready. The page is keyed on the answer: when the probe answers after `PROBE_TIMEOUT_MS`, and the
 * page went on without MANAGED, the page is remounted once, so every device query in it is built again with MANAGED.
 * Re-rendering is not enough: the React Compiler keeps a filter built from unchanged inputs, and a backend whose
 * devices are all MANAGED kept answering "no devices" until something else changed (CU-17tkuw6e5x4).
 *
 * The answer is read through `useSyncExternalStore` with a server snapshot of "not known": the tab's stored answer
 * exists only in the browser, and reading it in the first client render would not match the server's HTML.
 */
export function DeviceStatusSupportGate({ children }: { children: ReactNode }) {
  const ready = useDeviceStatusReady('device status gate');
  const managed = useManagedStatusSupported();
  const fallback = usePageFallback();

  useEffect(() => {
    if (isKnown()) return undefined;
    const timer = setTimeout(() => {
      // No answer in time: go on without MANAGED (every backend accepts that); the probe may still answer.
      if (!isManagedStatusSupportKnown()) setManagedStatusSupported(false);
      announce();
    }, PROBE_TIMEOUT_MS);
    probe ??= resolveManagedStatusSupport();
    // Announced on time and late alike: a late answer that differs re-keys the page; one that does not changes nothing.
    void probe.finally(() => {
      clearTimeout(timer);
      announce();
    });
    return () => clearTimeout(timer);
  }, []);

  // While it waits, the shell's stand-in for the page: a landing route's skeleton, the shell's loader elsewhere
  // (`PageSlot`). Drawing nothing emptied the centre for that long (CU-17tkuw69uzq, CU-17tkuw6e5x4).
  return ready ? <Fragment key={managed ? 'managed' : 'unmanaged'}>{children}</Fragment> : <>{fallback}</>;
}
