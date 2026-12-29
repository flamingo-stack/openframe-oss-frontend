'use client';

import { useState } from 'react';
import { useManhattanCentreStore } from './manhattan-centre-store';

/** The panels the compact top bar opens over the centre: the chats from the left, the navigation from the right. */
export type CompactDrawer = 'chats' | 'navigation';

interface CompactDrawersOptions {
  /** Closes the notifications: the third panel over the centre, open from the chats' own footer. */
  closeNotifications: (() => void) | undefined;
}

/** {@link useCompactDrawers}: which drawer is out, what the bar's buttons do and what each sidebar's config takes. */
export interface CompactDrawers {
  openDrawer: CompactDrawer | null;
  toggle: (drawer: CompactDrawer) => void;
  closeAll: () => void;
  /** The chats sidebar closes on the centre's own command (`chatsDismiss`), which this uses too. */
  chats: { revealSignal: number; onOverlayOpenChange: (open: boolean) => void };
  navigation: { revealSignal: number; dismissSignal: number; onOverlayOpenChange: (open: boolean) => void };
}

/**
 * The two sidebars where they are drawers under the Manhattan v2 compact top bar (`ManhattanSqueeze.compact`): each
 * replaces the other and the notifications, as on a phone (CU-17tkuw6jczw).
 *
 * The sidebars own their open state: they close on Escape, the scrim, a pick, a new page and a wider window by
 * themselves. So nothing here is set by a click: the buttons send commands, and `openDrawer` is what the sidebars
 * report. A second click on a button therefore closes what is really open.
 */
export function useCompactDrawers({ closeNotifications }: CompactDrawersOptions): CompactDrawers {
  const [openDrawer, setOpenDrawer] = useState<CompactDrawer | null>(null);
  const [chatsReveal, setChatsReveal] = useState(0);
  const [navigationReveal, setNavigationReveal] = useState(0);
  const [navigationDismiss, setNavigationDismiss] = useState(0);
  const dismissChats = useManhattanCentreStore(s => s.dismissChats);

  const dismiss = (drawer: CompactDrawer) => {
    if (drawer === 'chats') dismissChats();
    else setNavigationDismiss(n => n + 1);
  };
  const toggle = (drawer: CompactDrawer) => {
    if (openDrawer === drawer) {
      dismiss(drawer);
      return;
    }
    closeNotifications?.();
    dismiss(drawer === 'chats' ? 'navigation' : 'chats');
    if (drawer === 'chats') setChatsReveal(n => n + 1);
    else setNavigationReveal(n => n + 1);
  };
  // When one drawer replaces the other, both report in the same pass, in either order: a close clears only its own.
  const report = (drawer: CompactDrawer, open: boolean) =>
    setOpenDrawer(current => {
      if (open) return drawer;
      return current === drawer ? null : current;
    });

  return {
    openDrawer,
    toggle,
    closeAll: () => {
      dismiss('chats');
      dismiss('navigation');
    },
    chats: { revealSignal: chatsReveal, onOverlayOpenChange: open => report('chats', open) },
    navigation: {
      revealSignal: navigationReveal,
      dismissSignal: navigationDismiss,
      onOverlayOpenChange: open => report('navigation', open),
    },
  };
}
