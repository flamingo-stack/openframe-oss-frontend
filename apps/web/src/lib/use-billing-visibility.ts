'use client';

import { useSyncExternalStore } from 'react';
import { isBillingHidden, isBillingReadOnly } from './billing-visibility';

/** A document cannot change shell mid-session, so there is nothing to subscribe to. */
function subscribe(): () => void {
  return () => {};
}

/** The server's markup, made with no shell to ask: the web's billing, then the shell's answer on hydration. */
const webAnswer = (): boolean => false;
const noAnswer = (): null => null;

/**
 * `isBillingHidden()` made safe to branch on during render, as `useIsMobileShell` is for its predicate: the tier still
 * comes from `billing-visibility.ts`, only the hydrating render answers the web's.
 */
export function useIsBillingHidden(): boolean {
  return useSyncExternalStore(subscribe, isBillingHidden, webAnswer);
}

/** `isBillingReadOnly()` made safe to branch on during render, the same way. */
export function useIsBillingReadOnly(): boolean {
  return useSyncExternalStore(subscribe, isBillingReadOnly, webAnswer);
}

/**
 * `isBillingHidden()`, or `null` in the render that hydrates prerendered markup: for a page that is another page where
 * billing is hidden, and must not guess even for that one render.
 */
export function useBillingHiddenAnswer(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, isBillingHidden, noAnswer);
}
