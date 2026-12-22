'use client';

import { useSyncExternalStore } from 'react';
import { type ShellKind, shellKind } from '@/lib/platform';

/** A document cannot change shell mid-session, so there is nothing to subscribe to. */
function subscribe(): () => void {
  return () => {};
}

function getServerSnapshot(): null {
  return null;
}

/**
 * The shell this document runs in, or `null` in the render that hydrates prerendered markup, which was made with no
 * shell to ask. For a page that differs per shell as a whole and must not guess even for that one render, as
 * {@link useIsMobileShell} and {@link useIsDesktopShell} do (they answer "web" there).
 */
export function useShellKind(): ShellKind | null {
  return useSyncExternalStore<ShellKind | null>(subscribe, shellKind, getServerSnapshot);
}
