'use client';

import {
  AppColumnHeader,
  type AppColumnHeaderCrumbs,
  type AppLayoutWorkAreaMode,
  ColumnBackSlot,
  type ColumnCrumbs,
  useColumnCrumbs,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { previewFadeMask } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ManhattanStartWork } from '@/app/(app)/mingo/home/manhattan-start-work';
import { useMingoChat, useMingoChatThreadOnScreen } from '@/app/(app)/mingo/providers/mingo-chat-provider';
import { useChatPageNodeStore } from '@/app/components/mingo-shell/chat-page-node-store';
import { type ComposerRoute, composerRouteOf, isSheetRoute } from '@/app/components/mingo-shell/mingo-dock-route';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { navModuleOf, navModulePath, navModuleSectionedLabel } from '@/lib/navigation-config';
import {
  MANHATTAN_CHAT_CLOSED_SEED_ATTRIBUTE,
  readManhattanChatClosed,
  writeManhattanChatClosed,
} from '@/lib/navigation-sidebar-state';
import { routes, withMingoDialog } from '@/lib/routes';
import { crumbClick } from './crumb-click';
import { effectiveModeOf, useManhattanCentreStore, workAreaModeOf } from './manhattan-centre-store';
import { ManhattanComposerPortal, ManhattanComposerSlot } from './manhattan-composer-host';
import { ManhattanDockContext } from './manhattan-dock-context';
import { MANHATTAN_COMPACT_BELOW } from './use-manhattan-squeeze';

/** What the Manhattan v2 centre hands `AppLayout` (`chatColumn`, `workAreaMode`, `pageHeader`, the dock). */
export interface ManhattanCentreSlots {
  /** The columns the centre asks the work area for. */
  mode: AppLayoutWorkAreaMode;
  /** The work area's report of the columns it shows (`AppLayout` `onWorkAreaShownModeChange`). */
  onShownModeChange: (shown: AppLayoutWorkAreaMode) => void;
  /** The chat covers the page (chat full screen): the page is not on screen. */
  pageHidden: boolean;
  chatColumn: ReactNode;
  pageHeader: ReactNode;
  /** The composer dock as the v2 centre holds it: rendered once, in the dock under the page or at the column's foot. */
  wrapDock: (dock: ReactNode) => ReactNode;
  /** The dock lies over the page's end (`composerDockFloats`): only while it is under the page; always on Start Work. */
  dockFloats: (floats: boolean) => boolean;
}

/** `localStorage` key of the chat / page divider (declared beside the root layout's seeds). */
export { MANHATTAN_WORK_AREA_STORAGE_KEY } from '@/lib/navigation-sidebar-state';

/**
 * How far the divider squeezes the chat or the page past its min width: to 30% of it.
 * The column keeps its content at the min width, scrolled sideways, and a shadow along
 * the divider marks it, so the other column keeps growing.
 */
export const MANHATTAN_WORK_AREA_SQUEEZE_FLOOR = 0.3;

/**
 * The column's composer: the lib's chat `<section>` takes the column's inset in place of the dock's, and the
 * composer card is at most 800px (Figma `chat/composer`, node 4368:13203), centred in the column, as it is under a
 * page (CU-17tkuw69vdn). The section holds the column's inset (`spacing-system-lf`) and, inside it, the composer's
 * own (`spacing-system-m`, from `content-md`), so its max width is the card's 800px plus both on each side. Below
 * that width nothing changes: the card spans the column minus its inset. The thread above keeps the column's width.
 * Only that section, the outermost in the slot: Tailwind writes this as `.slot section:not(.slot section section)`,
 * so a section drawn inside the chat (the Getting Started block above the composer) keeps its own padding. A bare
 * `[&_section]` reached them all.
 */
const COLUMN_COMPOSER_SECTION =
  '[&_section:not(&_section_section)]:max-w-[calc(800px+2*var(--spacing-system-lf)+2*var(--spacing-system-m))] [&_section:not(&_section_section)]:px-[var(--spacing-system-lf)]';

/**
 * The Manhattan v2 centre: the chat column and the page column of
 * `AppLayout`'s work area, which shows when (plan D5, table T), and their headers (matrix H).
 * Mounted unconditionally around the layout inside `MingoChatProvider` (it reads the open
 * chat) and told whether it is on through `enabled` (a SaaS tenant); off, it hands `null`.
 */
export function ManhattanCentre({
  enabled,
  compact = false,
  chatEnabled = true,
  startWorkLive = true,
  children,
}: {
  enabled: boolean;
  /** No room for two columns (`ManhattanSqueeze.compact`): one column, the sidebars as drawers. */
  compact?: boolean;
  /** The session has a chat (off behind the paywall): without one every page is alone. */
  chatEnabled?: boolean;
  /** Start Work in the chat column reads its blocks (`ManhattanStartWork` `live`): off while the shell holds. */
  startWorkLive?: boolean;
  children: (centre: ManhattanCentreSlots | null) => ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const route = composerRouteOf(pathname);
  const { chat } = useMingoChat();
  const openDialogId = chat?.state.activeDialogId ?? null;
  const chatView = useManhattanCentreStore(s => s.chatView);
  const setChatView = useManhattanCentreStore(s => s.setChatView);
  const shownMode = useManhattanCentreStore(s => s.shownMode);
  const setShownMode = useManhattanCentreStore(s => s.setShownMode);
  const whatToAskInColumn = useManhattanCentreStore(s => s.whatToAskInColumn);
  const setWhatToAskInColumn = useManhattanCentreStore(s => s.setWhatToAskInColumn);
  const oneColumn = enabled && compact;
  // A phone: the page alone (its chats are their pages, its list the top bar's Mingo button).
  // `undefined` until the media query answers (a layout effect after the first render): until
  // then a phone reads as a desktop.
  const mdUp = useMdUp();
  const phone = mdUp === false;
  // Something in the chat column to show: the open chat, its first send on the way (no id yet),
  // or the "What to ask Mingo?" answer. Without one the column is Start Work.
  const hasConversation = openDialogId !== null || whatToAskInColumn || (chat?.state.messages.length ?? 0) > 0;
  const chatPageThread = useChatPageNodeStore(s => s.threadReady);
  const mode = workAreaModeOf(route, hasConversation, chatView, {
    compact: oneColumn,
    phone,
    chatEnabled,
    chatPageThread,
  });
  // What is on screen: the page alone where the row had no room for the split asked for.
  const shown = effectiveModeOf(mode, shownMode);

  // The "What to ask Mingo?" answer becomes a chat once a pick sends; leaving for Mingo's own
  // pages (a new chat, a chat's page) lets it go.
  useEffect(() => {
    if (whatToAskInColumn && (openDialogId !== null || route === 'home' || route === 'chat')) {
      setWhatToAskInColumn(false);
    }
  }, [whatToAskInColumn, openDialogId, route, setWhatToAskInColumn]);

  // The chat column the user closed before a reload (CU-17tkuw66xzn): back to `hidden` before the first frame the
  // client draws, on a window wide enough for two columns. The view starts at `split` like the server's markup, so
  // hydration matches; the `<head>` seed kept the split's chat column off the first paint until now, and its mark goes
  // once the view holds the choice. A narrower window keeps one column's own rules, unchanged, and the choice waits
  // for the window to widen to two columns (`chatClosedPendingRef`, below).
  const chatClosedRestoredRef = useRef(false);
  const chatClosedPendingRef = useRef(false);
  useLayoutEffect(() => {
    if (!enabled || chatClosedRestoredRef.current) return;
    chatClosedRestoredRef.current = true;
    const twoColumns =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(`(min-width: ${MANHATTAN_COMPACT_BELOW}px)`).matches
        : window.innerWidth >= MANHATTAN_COMPACT_BELOW;
    if (readManhattanChatClosed()) {
      if (twoColumns) setChatView('hidden');
      else chatClosedPendingRef.current = true;
    }
    document.documentElement.removeAttribute(MANHATTAN_CHAT_CLOSED_SEED_ATTRIBUTE);
  }, [enabled, setChatView]);

  // The dock reads it from the store (it is rendered elsewhere).
  const setCompact = useManhattanCentreStore(s => s.setCompact);
  useEffect(() => setCompact(oneColumn), [oneColumn, setCompact]);
  // A chat opened (picked in the history or the chats drawer, a notification, a first send from the composer under a
  // page): the chats drawer has done its job, and a chat the user closed or put behind the page comes back beside it.
  // The chat a reload brings back behind the pages (`restoredDialogId`) was not opened: a column closed stays closed.
  // A chat the user opens lets the stored closed column go at any width (one column stores nothing otherwise).
  const dismissChats = useManhattanCentreStore(s => s.dismissChats);
  const restoredDialogId = useManhattanCentreStore(s => s.restoredDialogId);
  const setRestoredDialogId = useManhattanCentreStore(s => s.setRestoredDialogId);
  const previousDialogRef = useRef(openDialogId);
  useEffect(() => {
    if (previousDialogRef.current === openDialogId) return;
    previousDialogRef.current = openDialogId;
    // Seen once: the next selection is the user's, whichever chat it is.
    if (restoredDialogId !== null) setRestoredDialogId(null);
    if (openDialogId === null || openDialogId === restoredDialogId) return;
    chatClosedPendingRef.current = false;
    writeManhattanChatClosed(false);
    if (oneColumn) dismissChats();
    else if (chatView === 'hidden') setChatView('split');
  }, [oneColumn, openDialogId, restoredDialogId, setRestoredDialogId, dismissChats, chatView, setChatView]);

  // The user's choice of view (the chat closed, the page full screen, the chat full screen) holds on every page opened
  // after it, until a chat opened or a reload (which keeps only a closed column, above). In one column (compact) a new
  // page is shown and the chat waits behind it: that `hidden` is the layout's, not the user's, and is let go once two
  // columns are back (below).
  const hiddenByOneColumnRef = useRef(false);
  const previousPathRef = useRef(pathname);
  useEffect(() => {
    if (!enabled || previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    if (route !== 'page' && route !== 'full-width') return;
    if (oneColumn && chatView !== 'hidden') {
      hiddenByOneColumnRef.current = true;
      setChatView('hidden');
    }
  }, [enabled, oneColumn, pathname, route, chatView, setChatView]);
  // Any other view set since (a button, a link) makes the next `hidden` the user's again.
  useEffect(() => {
    if (chatView !== 'hidden') hiddenByOneColumnRef.current = false;
  }, [chatView]);

  // While the chat covers the page (the chat full screen; in one column the chat over the page)
  // the page cannot move the URL itself: a change there is the chat's — a link in a Mingo
  // answer, a notification — and the page it leads to comes on screen, beside the chat (in
  // one column instead of it). A detail page's link to another one changes only the query
  // (`/devices/details?id=`), so the pathname rule above does not see it (CU-17tkuw6611c).
  // A page alone (`hidden`) keeps its own query changes (tabs, filters) to itself.
  const coversPage = oneColumn ? chatView !== 'hidden' && hasConversation : chatView === 'full';
  const showLinkedPage = () => {
    if (oneColumn) setChatView('hidden');
    else setChatView('split');
  };
  const previousSearchRef = useRef({ pathname, search });
  useEffect(() => {
    const previous = previousSearchRef.current;
    if (previous.pathname === pathname && previous.search === search) return;
    previousSearchRef.current = { pathname, search };
    // A new pathname is the rule above's.
    if (!enabled || previous.pathname !== pathname) return;
    if (route !== 'page' && route !== 'full-width') return;
    if (coversPage) showLinkedPage();
  });
  // A link in the chat to the page already behind it changes nothing in the URL: the chat says so.
  const linkedPageRequests = useManhattanCentreStore(s => s.linkedPageRequests);
  const previousLinkRequestsRef = useRef(linkedPageRequests);
  useEffect(() => {
    if (previousLinkRequestsRef.current === linkedPageRequests) return;
    previousLinkRequestsRef.current = linkedPageRequests;
    if (enabled && coversPage) showLinkedPage();
  });

  // One column's own `hidden` (the page shown, the chat behind it) is not the user's choice:
  // widened back to two columns, the chat comes beside the page again. A chat the user closed stays closed, the one
  // closed before a reload on a narrow window included (`chatClosedPendingRef`): it is applied now.
  const previousOneColumnRef = useRef(oneColumn);
  useEffect(() => {
    if (previousOneColumnRef.current === oneColumn) return;
    previousOneColumnRef.current = oneColumn;
    // Two columns only when the shell is on: the centre switched off (`enabled`) is no widening.
    if (oneColumn || !enabled) return;
    if (chatClosedPendingRef.current) {
      chatClosedPendingRef.current = false;
      hiddenByOneColumnRef.current = false;
      setChatView('hidden');
      return;
    }
    if (chatView === 'hidden' && hiddenByOneColumnRef.current) setChatView('split');
  }, [oneColumn, enabled, chatView, setChatView]);

  // "Close page" with the chat waiting behind the page: the chat stops waiting once its page
  // is on screen (where the view draws nothing), not before — set at the click, the page
  // being left would show the chat beside it until the chat's page loads.
  const showChatOnArrivalRef = useRef(false);
  useEffect(() => {
    if (!showChatOnArrivalRef.current) return;
    if (route === 'chat') {
      showChatOnArrivalRef.current = false;
      setChatView('split');
    }
  }, [route, setChatView]);
  // Gone elsewhere instead (the navigation was overtaken): the request lapses.
  useEffect(() => {
    if (route !== 'chat') showChatOnArrivalRef.current = false;
  }, [pathname, route]);

  // The pages the chat goes back beside ("Show side by side" on a chat's page). The
  // Mingo-first shell records them in its sheet, which v2 does not draw.
  const rememberPage = useMingoSheetStore(s => s.rememberPage);
  const rememberOutsidePage = useMingoSheetStore(s => s.rememberOutsidePage);
  useEffect(() => {
    if (!enabled) return;
    // Without a legacy `?mingoDialog=` (its bridge forwards to the chat page, so going
    // back to the page with it would land on the chat again).
    const href = withMingoDialog(search ? `${pathname}?${search}` : pathname, null);
    if (route !== 'chat') rememberPage(href);
    if (isSheetRoute(route)) rememberOutsidePage(href);
  }, [enabled, pathname, search, route, rememberPage, rememberOutsidePage]);

  // Two columns fit the window: Start Work's title, and the page header's layout and close buttons.
  const fitsTwoColumns = !oneColumn && !phone;
  const slots: ManhattanCentreSlots | null = enabled
    ? {
        mode,
        onShownModeChange: setShownMode,
        pageHidden: shown === 'chat',
        chatColumn: (
          <ManhattanChatColumn
            shown={shown !== 'page'}
            viewportKnown={mdUp !== undefined}
            onScreen={shown !== 'page' && openDialogId !== null}
            // A chat's own page is the chat, a new one included ("What to ask Mingo?").
            startWork={!hasConversation && route !== 'chat'}
            startWorkLive={startWorkLive}
            onCloseStartWork={() => setChatView('hidden')}
            onWhatToAsk={() => setWhatToAskInColumn(true)}
          />
        ),
        // At every width (CU-17tkuw6dnq7): a page's breadcrumbs are its way back, under the top bar in one column
        // (compact) and on a phone. Only the layout and close buttons need a second column to go full screen over
        // or close back to; Start Work's title only beside one.
        pageHeader: (
          <ManhattanPageHeader
            route={route}
            pathname={pathname}
            twoColumns={fitsTwoColumns}
            mode={shown}
            openDialogId={openDialogId}
            canShowChat={chatEnabled}
            onFullScreen={() => setChatView('hidden')}
            onRestoreSplit={() => setChatView('split')}
            onShowChat={() => {
              showChatOnArrivalRef.current = true;
            }}
          />
        ),
        wrapDock: dock => (
          <>
            <ManhattanComposerPortal>{dock}</ManhattanComposerPortal>
            <ManhattanComposerSlot place="page" active={shown === 'page'} />
          </>
        ),
        // Start Work is a page of blocks ("Needs you"), not a centred greeting: the dock lies
        // over its end and the page fades out under it, as on the Mingo-first dashboard.
        dockFloats: floats => shown === 'page' && (floats || route === 'home'),
      }
    : null;

  // A page's Back goes into the page column's header (CU-17tkuw670yr), as its breadcrumbs (CU-17tkuw6dnq7), at
  // every width, once. Only where that header draws them (a page, not Start Work or a chat's page); elsewhere the
  // page keeps its own. Always rendered: unwrapping it would remount the page.
  const pageBackInHeader = enabled && (route === 'page' || route === 'full-width');
  return (
    <ManhattanDockContext.Provider value={enabled}>
      <ColumnBackSlot enabled={pageBackInHeader}>{children(slots)}</ColumnBackSlot>
    </ManhattanDockContext.Provider>
  );
}

interface ManhattanChatColumnProps {
  shown: boolean;
  /** The media query has answered: `shown` is not the first render's guess. */
  viewportKnown: boolean;
  onScreen: boolean;
  /** No conversation to show: Start Work takes the column, over the composer. */
  startWork: boolean;
  startWorkLive: boolean;
  onCloseStartWork: () => void;
  onWhatToAsk: () => void;
}

/**
 * The chat column: the node the session's chat portals its header and thread into, and
 * under it the composer's place while the column is on screen. With no conversation it is
 * Start Work (CU-17tkuw65znp). Once shown, Start Work stays mounted for the session, behind
 * an open chat and in a hidden column alike (CU-17tkuw66n0m): it keeps its scroll, and its
 * blocks are not read again each time the column or a chat comes and goes.
 */
function ManhattanChatColumn({
  shown,
  viewportKnown,
  onScreen,
  startWork,
  startWorkLive,
  onCloseStartWork,
  onWhatToAsk,
}: ManhattanChatColumnProps) {
  const setThreadNode = useManhattanCentreStore(s => s.setThreadNode);
  // Over Start Work the composer lies over the column's end, as the dock does over Start Work
  // on Mingo's home: Start Work runs on under it and fades out over its height.
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  // Measured while the column is on screen only: hidden, it lends the composer to the dock under
  // the page, and a padding gone to 0 would clamp Start Work's scroll in the hidden column.
  const dockHeight = useElementHeight(shown && startWork ? dock : null);
  // Mounted the first time it is on screen, not before: a session that never shows it (a chat
  // page, a phone) does not read its blocks. Not on the first render's guess either
  // (`viewportKnown`): the latch never lets go.
  const [startWorkMounted, setStartWorkMounted] = useState(false);
  if (shown && startWork && viewportKnown && !startWorkMounted) setStartWorkMounted(true);
  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col bg-ods-bg">
      {onScreen && <ThreadOnScreen />}
      {startWorkMounted && (
        <div
          data-testid="manhattan-start-work-column"
          className={cn('flex min-h-0 flex-1 flex-col', !startWork && 'hidden')}
        >
          <AppColumnHeader title="Start Work" onClose={onCloseStartWork} closeLabel="Close Start Work" />
          <div
            data-testid="manhattan-start-work-scroller"
            className="min-h-0 flex-1 overflow-y-auto"
            style={dockHeight > 0 ? previewFadeMask(`calc(100% - ${dockHeight}px)`) : undefined}
          >
            <div style={{ paddingBottom: dockHeight }}>
              <ManhattanStartWork variant="column" live={startWorkLive} onWhatToAsk={onWhatToAsk} />
            </div>
          </div>
        </div>
      )}
      <div
        ref={setThreadNode}
        data-testid="manhattan-chat-thread"
        className={cn('flex min-h-0 flex-1 flex-col', startWork && 'hidden')}
      />
      {/* The composer's ground spans the column edge to edge, and the composer card is inset in it
          and 800px at most, centred (`COLUMN_COMPOSER_SECTION`). Over Start Work it floats: Start Work runs on
          under its ground and fades out above it. The width and inset go to the composer's own
          section only (the outermost in the slot), not to the sections drawn inside the chat
          above the composer: the Getting Started block took the column's 24px inset as its
          own padding (CU-17tkuw66yf1). */}
      <div
        ref={setDock}
        data-testid="manhattan-column-dock"
        className={cn('shrink-0', startWork && 'pointer-events-none absolute inset-x-0 bottom-0 z-10')}
      >
        <ManhattanComposerSlot place="column" active={shown} className={COLUMN_COMPOSER_SECTION} />
      </div>
    </div>
  );
}

/**
 * An element's height, live (`ResizeObserver`, which reports it once on observe); without one,
 * the last height measured (0 before any). A new height renders in the frame the element changed
 * in: set from the observer as a plain update, it rendered after that frame was painted, and Start
 * Work under the column's composer kept the old padding for a frame (CU-17tkuw6633f, as the
 * shell's own dock inset).
 */
function useElementHeight(element: HTMLElement | null): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    // None yet: the report on observe sets the first one.
    let last = -1;
    const observer = new ResizeObserver(() => {
      const next = element.offsetHeight;
      if (next === last) return;
      last = next;
      flushSync(() => setHeight(next));
    });
    // Its border box, what `offsetHeight` reads: a padding or border change is a new height too.
    observer.observe(element, { box: 'border-box' });
    return () => observer.disconnect();
  }, [element]);
  return height;
}

/** The open chat's thread is on screen (its notifications skip the popup and are read on arrival). */
function ThreadOnScreen() {
  useMingoChatThreadOnScreen();
  return null;
}

/**
 * The title of a page the navigation has no entry for (reached from Start Work, the chat
 * history's ⋯ or a notification). Path prefixes, compared as the sidebar's active checks are.
 */
const PAGES_OUTSIDE_NAV: ReadonlyArray<{ prefix: string; title: string }> = [
  { prefix: routes.mingo.archive, title: 'Chat Archive' },
  { prefix: routes.approvals, title: 'Needs approval' },
  { prefix: routes.notifications(), title: 'Notifications' },
];

/** The first crumb of a page: its module (or its page outside the navigation), and where that leads. */
function sectionOf(pathname: string | null): { label: string; href: string } | null {
  if (!pathname) return null;
  const moduleId = navModuleOf(pathname);
  if (moduleId) return { label: navModuleSectionedLabel(moduleId), href: navModulePath(moduleId) };
  const page = PAGES_OUTSIDE_NAV.find(entry => pathname.startsWith(entry.prefix));
  return page ? { label: page.title, href: page.prefix } : null;
}

/**
 * The page header's breadcrumbs (CU-17tkuw6dnq7): a section's main page (no Back) its section's name alone; a page
 * with a Back, the section, the levels the page passes (`useColumnParents`), then its own title. Each crumb goes back
 * in history to its page when that page is the one right behind (`crumbClick`), else opens it. `null` for a page
 * with a Back and no title: the header keeps the section's name and the Back.
 */
function pageCrumbsOf(
  section: { label: string; href: string } | null,
  page: ColumnCrumbs | null,
): AppColumnHeaderCrumbs | null {
  if (!page) return { parents: [], current: section?.label ?? '' };
  if (!page.title && !page.titleLoading) return null;
  const levels = section ? [section, ...page.parents] : page.parents;
  return {
    parents: levels.map(level => ({ ...level, onClick: crumbClick(level.href, page.onLeave) })),
    current: page.title ?? '',
    currentLoading: page.titleLoading,
  };
}

interface ManhattanPageHeaderProps {
  route: ComposerRoute;
  pathname: string | null;
  /** The window fits two columns: Start Work's title and the layout and close buttons are drawn. */
  twoColumns: boolean;
  mode: AppLayoutWorkAreaMode;
  openDialogId: string | null;
  /** The session has a chat to bring back beside the page (not behind the paywall). */
  canShowChat: boolean;
  onFullScreen: () => void;
  onRestoreSplit: () => void;
  /** "Close page" with a chat waiting behind: it no longer waits (`chatView` back to `split` once its page is up). */
  onShowChat: () => void;
}

/**
 * The page column's header (plan matrix H): Start Work's title alone; on a page its
 * breadcrumbs (its module's name, the levels above it and its title, CU-17tkuw6dnq7), then in split "Full screen" (the chat waits behind the page) and
 * "Close page" (the chat alone, on its page), alone (the user's full screen or closed chat)
 * "Show the chat beside the page" — the chat, or Start Work with none open — and "Close page"
 * (that chat on its page; Start Work when no chat is open). A chat's own page draws none: the
 * chat's header is its header. Closing a page ends it, a remote session with it (CU-17tkuw66n0m).
 */
/**
 * What of the page header needs a window wide enough for two rails and the centre
 * (`MANHATTAN_COMPACT_BELOW`, 912px): Start Work's title, and on a page the layout and close
 * buttons (there is no second column to go full screen over or close back to). Below it the
 * breadcrumbs stay, under the phone or compact top bar (CU-17tkuw6dnq7). The centre drops these
 * in JS too (`phone`, `oneColumn`), but those read the window only once the page has hydrated:
 * the server's markup, and the first paint with it, would show them on a phone and then take them
 * away. Hidden in CSS, the first paint is right. `max-[911px]`, not `max-[912px]`: Tailwind's
 * `max-[N]` is `max-width: N`, inclusive, and at exactly 912px the window is wide enough for the
 * two columns.
 */
const PAGE_HEADER_WINDOW_CLASS = 'max-[911px]:hidden';

function ManhattanPageHeader({
  route,
  pathname,
  twoColumns,
  mode,
  openDialogId,
  canShowChat,
  onFullScreen,
  onRestoreSplit,
  onShowChat,
}: ManhattanPageHeaderProps) {
  const router = useRouter();
  // The page's Back, title and levels, handed over by its title (`ColumnBackSlot` above): the
  // breadcrumbs, and the Back's own handler where the page has no title (CU-17tkuw6dnq7).
  const page = useColumnCrumbs();
  if (route === 'chat') return null;
  if (route === 'home') {
    return twoColumns ? <AppColumnHeader title="Start Work" className={PAGE_HEADER_WINDOW_CLASS} /> : null;
  }
  const section = sectionOf(pathname);
  const crumbs = pageCrumbsOf(section, page) ?? undefined;
  // The open chat alone, on its page, whether it sits beside the page or waits behind it
  // (page full screen); Start Work only when no chat is open.
  // The chat comes forward: the next page shows it beside, as after closing from split.
  const closePage = () => {
    if (!openDialogId) {
      router.push(routes.mingo.home);
      return;
    }
    if (mode !== 'split') onShowChat();
    router.push(routes.mingo.chat(openDialogId));
  };
  // The breadcrumbs start where a section's title does, 24px in (16px on a phone): no Back cell before them
  // (CU-17tkuw6dnq7). The layout and close buttons only where the window fits two columns, hidden in CSS too so the
  // first paint is right.
  const shared = {
    title: section?.label ?? '',
    crumbs,
    back: crumbs ? null : page?.back,
    buttonCellClassName: PAGE_HEADER_WINDOW_CLASS,
    onClose: twoColumns ? closePage : undefined,
    closeLabel: 'Close page',
  };
  if (mode === 'split') {
    return (
      <AppColumnHeader
        {...shared}
        layoutAction={twoColumns ? 'fullscreen' : undefined}
        layoutActionLabel="Full screen page"
        onLayoutAction={onFullScreen}
      />
    );
  }
  return (
    <AppColumnHeader
      {...shared}
      // The chat (or Start Work) comes back beside the page, with or without an open chat.
      layoutAction={twoColumns && canShowChat ? 'restore-split' : undefined}
      layoutActionLabel="Show the chat beside the page"
      onLayoutAction={onRestoreSplit}
    />
  );
}
