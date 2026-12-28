'use client';

import {
  AppColumnHeader,
  type AppColumnHeaderButtons,
  type AppLayoutWorkAreaMode,
  useColumnCrumbs,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import type { ComposerRoute } from '@/app/components/mingo-shell/mingo-dock-route';
import { MINGO_PART_CLASS } from '@/lib/no-mingo-seed';
import { routes } from '@/lib/routes';
import { isBelowSection, pageCrumbsOf, sectionOf, sectionTrailOf } from './page-crumbs';

interface ManhattanPageHeaderProps {
  route: ComposerRoute;
  pathname: string | null;
  /** The page's query (`useSearchParams().toString()`): a `?tab=` view's module names its first crumb. */
  search: string;
  /** The window fits two columns: Start Work's title and the layout and close buttons are drawn. */
  twoColumns: boolean;
  mode: AppLayoutWorkAreaMode;
  openDialogId: string | null;
  /**
   * The session's chat: `on` can be brought back beside the page; `locked` waits behind the paywall, with the page;
   * `none` is not for this person (no Mingo in their role): every page stands alone, with its breadcrumbs only.
   */
  chat: 'on' | 'locked' | 'none';
  onFullScreen: () => void;
  onRestoreSplit: () => void;
  /** "Close page" with a chat waiting behind: it no longer waits (`chatView` back to `split` once its page is up). */
  onShowChat: () => void;
}

/**
 * What of the page header needs a window wide enough for two rails and the centre
 * (`MANHATTAN_COMPACT_BELOW`, 912px): Start Work's title, a section's main page's header, and on a page the layout
 * and close buttons (there is no second column to go full screen over or close back to). Below it a page with a
 * parent keeps its breadcrumbs, under the phone or compact top bar (CU-17tkuw6dnq7). The centre drops these
 * in JS too (`phone`, `oneColumn`), but those read the window only once the page has hydrated:
 * the server's markup, and the first paint with it, would show them on a phone and then take them
 * away. Hidden in CSS, the first paint is right. `max-[911px]`, not `max-[912px]`: Tailwind's
 * `max-[N]` is `max-width: N`, inclusive, and at exactly 912px the window is wide enough for the
 * two columns.
 */
const PAGE_HEADER_WINDOW_CLASS = 'max-[911px]:hidden';

/**
 * The page column's header (plan matrix H): Start Work's title alone; on a page its
 * breadcrumbs (its module's name, the levels above it and its title, CU-17tkuw6dnq7), then in split "Full screen"
 * (the chat waits behind the page) and "Close page" (the chat alone, on its page), alone (the user's full screen or
 * closed chat) "Show the chat beside the page" — the chat, or Start Work with none open — and "Close page"
 * (that chat on its page; Start Work when no chat is open). A chat's own page draws none: the
 * chat's header is its header. Closing a page ends it, a remote session with it (CU-17tkuw66n0m).
 */
export function ManhattanPageHeader({
  route,
  pathname,
  search,
  twoColumns,
  mode,
  openDialogId,
  chat,
  onFullScreen,
  onRestoreSplit,
  onShowChat,
}: ManhattanPageHeaderProps) {
  const router = useRouter();
  // The page's Back, title and levels, handed over by its title (`ColumnBackSlot` in the centre): the
  // breadcrumbs (CU-17tkuw6dnq7), its levels alone where it has no title: no Back anywhere (CU-17tkuw6e71m).
  const page = useColumnCrumbs();
  if (route === 'chat') return null;
  if (route === 'home') {
    return twoColumns ? <AppColumnHeader title="Start Work" className={PAGE_HEADER_WINDOW_CLASS} /> : null;
  }
  const section = sectionOf(pathname, search);
  // The page hands them over from an effect: until then (the server's HTML, its first paint) a page under its section
  // is known by its address, and has the row with the trail's start in it. Not behind the paywall: the lock screen
  // stands in the page's place and has no trail.
  const awaitsPage = !page && chat !== 'locked' && isBelowSection(pathname, section);
  const push = (href: string) => router.push(href);
  const crumbs = (awaitsPage ? sectionTrailOf(section, push) : pageCrumbsOf(section, page, push)) ?? undefined;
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
  // In split the page goes full screen (the chat waits behind it); alone, the chat (or Start Work) comes back beside
  // it, with or without an open chat.
  const layout: AppColumnHeaderButtons['layout'] = !twoColumns
    ? undefined
    : mode === 'split'
      ? { action: 'fullscreen', label: 'Full screen page', onClick: onFullScreen }
      : chat === 'on'
        ? { action: 'restore-split', label: 'Show the chat beside the page', onClick: onRestoreSplit }
        : undefined;
  // The breadcrumbs start where a section's title does, 24px in (16px on a phone): no Back cell before them
  // (CU-17tkuw6dnq7). The layout and close buttons only where the window fits two columns, hidden in CSS too so the
  // first paint is right. Below 912px a section's main page (no Back) draws no header: under the top bar it would
  // only repeat the menu's open item (designer's answer, 2026-12-11).
  return (
    <AppColumnHeader
      title={section?.label ?? ''}
      crumbs={crumbs}
      className={page || awaitsPage ? undefined : PAGE_HEADER_WINDOW_CLASS}
      buttons={{
        layout,
        close: twoColumns && chat !== 'none' ? { onClick: closePage, label: 'Close page' } : undefined,
        // They move between the chat and the page: Mingo's, off the first paint without it (`no-mingo-seed.ts`).
        className: cn(PAGE_HEADER_WINDOW_CLASS, MINGO_PART_CLASS),
      }}
    />
  );
}
