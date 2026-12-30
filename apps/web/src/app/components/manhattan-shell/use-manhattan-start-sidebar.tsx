'use client';

import type { NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import { SidebarUpdateButton } from '@/app/components/sidebar-update-button';
import {
  MANHATTAN_CHATS_DRAWER_WIDTH,
  MANHATTAN_CHATS_EXPANDED_WIDTH,
  MANHATTAN_START_SIDEBAR_CLASS,
  SIDEBAR_RESIZE,
} from '@/lib/navigation-sidebar-state';
import { useManhattanCentreStore } from './manhattan-centre-store';
import {
  ManhattanChatsFooter,
  ManhattanChatsSection,
  ManhattanHomeRow,
  ManhattanStartWorkRow,
} from './manhattan-chats-sidebar';

interface ManhattanStartSidebarOptions {
  /** The shell is Manhattan v2. */
  enabled: boolean;
  /** The session has a chat: not behind the paywall, not without Mingo. */
  chatEnabled: boolean;
  /** The person's role has no Mingo (RBAC, CU-17tkuw6b73x). */
  noMingo: boolean;
  /** The lock screen is in `<main>`: the sidebar is inert. */
  locked: boolean;
  /** Start Work is the page on screen. */
  onHome: boolean;
  /** From md up: the time tracker and the bell mount here, not in the phone top bar. */
  ownsHeaderCells: boolean;
  /** Below two rails + 800px (`useManhattanSqueeze`): the sidebars are the top bar's drawers. */
  compact: boolean;
  currentPath: string;
  onNavigate: (path: string) => void;
  /** The user's choice, kept while there are no chats for when they come back. */
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  revealSignal: number;
  /** Told when the drawer opens and closes (`useCompactDrawers`). */
  onOverlayOpenChange: (open: boolean) => void;
  /** The class of both sidebars, which hides them in the compact band until the window is read. */
  className: string;
}

/**
 * Manhattan v2's left sidebar: the chats (Start Work, the history, the user row); the navigation is on the right.
 *
 * Without Mingo it holds no chats: it is its 56px rail at every width from md, with the way to Start Work and the user
 * row, beside the page in the compact band too, where the chats' drawer would open on nothing.
 */
export function useManhattanStartSidebar({
  enabled,
  chatEnabled,
  noMingo,
  locked,
  onHome,
  ownsHeaderCells,
  compact,
  currentPath,
  onNavigate,
  collapsed,
  onCollapsedChange,
  revealSignal,
  onOverlayOpenChange,
  className,
}: ManhattanStartSidebarOptions): NavigationSidebarConfig | undefined {
  // The chats drawer closes once a chat opens from it (`ManhattanCentre`), and on the top bar's command.
  const dismissSignal = useManhattanCentreStore(s => s.chatsDismiss);
  if (!enabled) return undefined;
  return {
    variant: 'grouped',
    items: [],
    surface: 'panel',
    toggle: 'none',
    footerInset: false,
    sectionDivider: false,
    // The chats take the sidebar's spare height: an empty list centres in it (Figma 1409:305752).
    sectionFill: true,
    currentPath,
    expandedWidth: MANHATTAN_CHATS_EXPANDED_WIDTH,
    drawerWidth: MANHATTAN_CHATS_DRAWER_WIDTH,
    resizable: SIDEBAR_RESIZE,
    onNavigate,
    topSlot: ({ minimized }) => (
      <>
        <SidebarUpdateButton minimized={minimized} />
        {noMingo ? (
          <ManhattanHomeRow minimized={minimized} active={onHome} disabled={locked} />
        ) : (
          <ManhattanStartWorkRow minimized={minimized} active={onHome} disabled={!chatEnabled} />
        )}
      </>
    ),
    // The sidebar's own toggle: the preference on a desktop, the overlay on a tablet.
    sectionSlot: chatEnabled
      ? ({ minimized, toggle }) => (
          <ManhattanChatsSection minimized={minimized} onExpand={toggle ?? (() => onCollapsedChange(false))} />
        )
      : undefined,
    footerSlot: ({ minimized, inDrawer, toggle }) => (
      <ManhattanChatsFooter
        minimized={minimized}
        locked={locked}
        ownsHeaderCells={ownsHeaderCells}
        inDrawer={inDrawer}
        onToggleCollapsed={noMingo ? undefined : (toggle ?? (() => onCollapsedChange(!collapsed)))}
      />
    ),
    collapsed: noMingo || collapsed,
    onCollapsedChange,
    overlay: compact && !noMingo ? 'drawer' : undefined,
    // As a drawer it opens under the compact top bar, which carries the logo: no second one over the chats.
    header: !compact,
    // No tablet rail between md and lg: v2's sidebars close only with their button.
    desktopFromMd: true,
    revealSignal,
    dismissSignal,
    onOverlayOpenChange,
    className: `${noMingo ? 'h-full' : className} ${MANHATTAN_START_SIDEBAR_CLASS}`,
  };
}
