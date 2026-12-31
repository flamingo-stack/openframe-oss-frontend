/**
 * What this app leaves in the browser for the hub's launch page (`app-links/memory` in the design system): that the
 * desktop app is used from here, and which workspace. Hints only, on the domain all of OpenFrame shares; nothing in
 * them signs anyone in. Each is one cookie with one value, so writing it again changes nothing.
 */
import {
  APP_LINK_COOKIES,
  APP_LINK_MEMORY_SECONDS,
  appLinkCookieDomain,
  isWorkspaceHost,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { writeCookie } from '../cookies';
import { isAppShell } from '../platform';
import { ownSite } from './site';

export function writeAppLinkCookie(name: string, value: string, maxAgeSeconds: number): void {
  const { hostname, protocol } = window.location;
  const domain = appLinkCookieDomain(hostname, ownSite());
  writeCookie({ name, value, maxAgeSeconds, domain, secure: protocol === 'https:' });
}

/** The desktop app is on this computer. */
export function rememberDesktopApp(): void {
  writeAppLinkCookie(APP_LINK_COOKIES.app, '1', APP_LINK_MEMORY_SECONDS);
}

/** "Always do this" ends: someone just chose otherwise. */
export function forgetAlways(): void {
  writeAppLinkCookie(APP_LINK_COOKIES.openIn, '', 0);
}

/** Someone is signed in to this workspace here. */
export function rememberWorkspace(): void {
  const { hostname } = window.location;
  if (isAppShell() || !isWorkspaceHost(hostname, ownSite())) return;
  writeAppLinkCookie(APP_LINK_COOKIES.workspace, hostname, APP_LINK_MEMORY_SECONDS);
}
