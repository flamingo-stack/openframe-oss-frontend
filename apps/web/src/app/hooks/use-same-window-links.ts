'use client';

import { useIsDesktopShell } from './use-is-desktop-shell';
import { useIsMobileShell } from './use-is-mobile-shell';
import { useIsMobileViewport } from './use-is-mobile-viewport';

/**
 * Whether a link that would normally open a new tab has to stay in this window.
 *
 * Two independent reasons, both true on a phone:
 *
 *   - **The mobile shell has no tabs.** On iOS a new window for a page of our
 *     own is silently dropped (see `FullFormLink`), so a chip that opens one is
 *     simply a dead click — the failure this hook was written for.
 *     Shell, not viewport, because an iPad running the mobile app is a wide
 *     viewport with the same dead click. An off-origin `location.assign` opens
 *     in the in-app browser (`ExternalLinksPlugin`), so an external link does
 *     not replace the app's page.
 *   - **A narrow window has tabs but shouldn't use one here.** Backgrounding
 *     the conversation into a tab the user has to hunt for is worse than
 *     navigating and coming back.
 *
 * That second term is WIDTH, not device, so a desktop browser window dragged under md
 * is treated as a phone on purpose. Above md a new tab is the polite option
 * because the chat drawer sits BESIDE the page; below it the core drawer goes
 * `inset-0` at this very breakpoint (`mobileBreakpoint = 800`) and covers the
 * page it would otherwise sit next to, which is the layout the argument for a
 * new tab rests on. Wide viewports keep opening new tabs, as before.
 *
 * Never in the desktop shell, at any width: there both reasons are reversed. Its
 * shell sends a new window's external URL to the system browser, while an
 * off-origin `location.assign` loads the remote page in the app's own window,
 * in place of the app and with no way back.
 */
export function useSameWindowLinks(): boolean {
  const isMobileViewport = useIsMobileViewport();
  const mobileShell = useIsMobileShell();
  const desktopShell = useIsDesktopShell();
  // A link target has no "still loading" state, so an unknown viewport keeps the
  // wide-screen answer — the same thing this returned before it could be unknown.
  return !desktopShell && (mobileShell || isMobileViewport === true);
}
