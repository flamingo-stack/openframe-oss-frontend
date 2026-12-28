'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { readSetupDone, SETUP_UNKNOWN_SEED_ATTRIBUTE } from '../lib/setup-done';

/**
 * Whether this device knows the signed-in user is past the setup; `null` on the server and while its HTML hydrates,
 * where storage cannot be read. The `<head>` script's mark covers that frame, and is lifted in the commit that
 * draws by the real answer.
 */
export function useSetupDone(): boolean | null {
  const done = useSyncExternalStore(
    useAuthStore.subscribe,
    () => readSetupDone(useAuthStore.getState().user?.id),
    () => null,
  );
  useLayoutEffect(() => {
    if (done !== null) document.documentElement.removeAttribute(SETUP_UNKNOWN_SEED_ATTRIBUTE);
  }, [done]);
  return done;
}
