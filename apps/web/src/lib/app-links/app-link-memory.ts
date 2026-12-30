/**
 * What this app leaves in the browser for the hub's launch page (`app-links/memory` in the design system): that the
 * desktop app is used from here, and which workspace. Hints only, on the domain all of OpenFrame shares; nothing in
 * them signs anyone in.
 */
import {
  APP_LINK_COOKIES,
  APP_LINK_ENVIRONMENTS,
  APP_LINK_MEMORY_SECONDS,
  appLinkEnvironmentOfApp,
  isWorkspaceHost,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { writeCookie } from '../cookies';
import { isAppShell } from '../platform';

export function writeAppLinkCookie(name: string, value: string, maxAgeSeconds: number): void {
  const { hostname, protocol } = window.location;
  const environment = appLinkEnvironmentOfApp(hostname);
  writeCookie({
    name,
    value,
    maxAgeSeconds,
    // Any other host (localhost, a preview) keeps it to itself.
    domain: environment ? `.${APP_LINK_ENVIRONMENTS[environment].sharedHost}` : undefined,
    secure: protocol === 'https:',
  });
}

/** The desktop app sent someone to this browser, so it is on this computer. */
export function rememberDesktopApp(): void {
  writeAppLinkCookie(APP_LINK_COOKIES.app, '1', APP_LINK_MEMORY_SECONDS);
}

/** Someone picked the desktop app over this browser: links open there from now on, whatever "Always" said before. */
export function chooseDesktopApp(): void {
  rememberDesktopApp();
  writeAppLinkCookie(APP_LINK_COOKIES.openIn, '', 0);
}

/** Someone is signed in to this workspace here. */
export function rememberWorkspace(): void {
  if (isAppShell()) return;
  const { hostname } = window.location;
  const environment = appLinkEnvironmentOfApp(hostname);
  if (environment && isWorkspaceHost(hostname, environment)) {
    writeAppLinkCookie(APP_LINK_COOKIES.workspace, hostname, APP_LINK_MEMORY_SECONDS);
  }
}
