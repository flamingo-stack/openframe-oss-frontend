'use client';

import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { NO_MINGO_SEED_ATTRIBUTE, readNoMingo, storeNoMingo } from '@/lib/no-mingo-seed';
import { usePermissionGate } from './use-permission-gate';

/** Whether this person has Mingo: `shown` with View on it (or roles off), `hidden` without, `loading` until known. */
export type MingoAccess = 'loading' | 'shown' | 'hidden';

/**
 * May the signed-in person use Mingo (RBAC, CU-17tkuw6b73x)? For what asks the chat backend: it refuses every chat,
 * approval and model request without `MINGO_VIEW`, so nothing is asked before `shown`. What is only drawn follows
 * {@link useMingoHidden}.
 */
export function useMingoAccess(): MingoAccess {
  const view = usePermissionGate('MINGO_VIEW');
  if (view === 'loading') return 'loading';
  return view === 'allowed' ? 'shown' : 'hidden';
}

const NEVER = () => () => {};

/** The last answer kept on this device for the signed-in user (`no-mingo-seed.ts`); `null` until hydrated. */
function useRememberedNoMingo(): boolean | null {
  const userId = useAuthStore(state => state.user?.id);
  return useSyncExternalStore(
    NEVER,
    () => readNoMingo(userId),
    () => null,
  );
}

/**
 * Whether Mingo's parts are left out of what is drawn: the chat, its entries and every "… with Mingo" button. A person
 * without Mingo sees none of them, not disabled ones. While the answer is read again it is the last one on this device,
 * so nothing of the chat flashes for them; for anyone else it is today's loading form.
 */
export function useMingoHidden(): boolean {
  const access = useMingoAccess();
  const remembered = useRememberedNoMingo();
  return access === 'hidden' || (access === 'loading' && remembered === true);
}

/**
 * {@link useMingoAccess} and {@link useMingoHidden} for the shell, which also keeps the answer for the next load and the
 * `<html>` mark in step with what it draws. Once per app; `enabled` off (an OSS tenant has no Mingo) it hides nothing.
 */
export function useMingoShell(enabled: boolean): { access: MingoAccess; hidden: boolean } {
  const access = useMingoAccess();
  const hidden = useMingoHidden() && enabled;
  const userId = useAuthStore(state => state.user?.id);
  const hydrated = useRememberedNoMingo() !== null;

  useEffect(() => {
    if (enabled && access !== 'loading') storeNoMingo(userId, access === 'hidden');
  }, [enabled, access, userId]);

  // Before the frame that draws by the same answer; not while hydrating, when the head script's mark still holds.
  useLayoutEffect(() => {
    if (hydrated) document.documentElement.toggleAttribute(NO_MINGO_SEED_ATTRIBUTE, hidden);
  }, [hydrated, hidden]);

  return { access, hidden };
}
