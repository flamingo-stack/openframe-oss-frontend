import { type AppLink, desktopAppUrl, openAppLink } from '@flamingo-stack/openframe-frontend-core/app-links';
import { isDesktopShell, isMobileShell } from './platform';

/** Fae runs on computers with the agent: never on a phone. */
export function canOpenFaeApp(): boolean {
  return !isMobileShell();
}

/**
 * Opens Fae, the end-user chat the agent installs on a device, on THIS machine,
 * with what `link` brings (by default nothing: its window comes forward).
 * Its scheme is claimed by the chat app itself (HKCU on Windows, `Info.plist`
 * on macOS).
 *
 * Hand the link to whatever claims the scheme. The desktop shell gives a
 * `window.open` of it to the OS (`APP_LINK_SCHEMES`); a browser asks the user
 * first. Neither can tell whether Fae is installed: without it nothing opens.
 */
export function openFaeApp(link: AppLink = openAppLink({ app: 'fae' })): void {
  const url = desktopAppUrl(link);
  if (isDesktopShell()) {
    window.open(url, '_blank');
    return;
  }
  window.location.assign(url);
}
