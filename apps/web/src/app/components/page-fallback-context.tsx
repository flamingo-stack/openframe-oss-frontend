'use client';

import { createContext, type ReactNode, useContext } from 'react';

/**
 * What the page slot draws while the page itself cannot: the landing page's skeleton on a landing route (Start Work,
 * Mingo's home, the dashboard), elsewhere nothing on SaaS and the shell's loader on a self-hosted tenant. The shell's
 * page slot (`PageSlot`) sets it once, for its boundary's fallback and for whatever stands between the boundary and the
 * page and waits before rendering it (a self-hosted tenant's `DeviceStatusSupportGate`). Without it the centre went
 * empty for as long as the page's chunk loaded or the gate waited, under the header (CU-17tkuw69uzq, CU-17tkuw6e5x4).
 */
const PageFallbackContext = createContext<ReactNode>(null);

export const PageFallbackProvider = PageFallbackContext.Provider;

/** The page slot's stand-in while the page cannot render; `null` outside a shell. */
export function usePageFallback(): ReactNode {
  return useContext(PageFallbackContext);
}
