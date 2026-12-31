/**
 * The open link that waits to be followed: through sign-in, sign-up, the setup and any reload on the way, for a day.
 *
 * - In a browser it is the `of_open` cookie: the hub writes it on the way here, on the domain every workspace shares.
 * - In the desktop and phone apps the shell hands each link over once (`receiveShellAppLinks`) and it is kept in this
 *   app's own storage.
 *
 * It is cleared only by whoever followed it. Every read goes through the shared parser, so nothing stored is trusted.
 */
import {
  APP_LINK_COOKIES,
  APP_LINK_WAIT_SECONDS,
  type AppLink,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { readCookie } from '../cookies';
import { isAppShell } from '../platform';
import { storeDownloadId } from '../registration-attribution';
import { writeAppLinkCookie } from './app-link-memory';
import { readOpenLink } from './site';

/** The cookie's own name, for the apps that keep the link in storage. */
const STORAGE_KEY = APP_LINK_COOKIES.link;

const arrived = new Set<() => void>();

/** Called when a link reaches an app that is already open. Returns how to stop. */
export function onAppLinkArrived(callback: () => void): () => void {
  arrived.add(callback);
  return () => {
    arrived.delete(callback);
  };
}

function readStored(): string | null {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof stored !== 'object' || stored === null || !('address' in stored) || !('until' in stored)) return null;
    const { address, until } = stored;
    return typeof address === 'string' && typeof until === 'number' && until > Date.now() ? address : null;
  } catch {
    // Storage this window may not read, or something else under our key: no link waits.
    return null;
  }
}

export interface WaitingAppLink {
  address: string;
  link: AppLink;
}

function readAddress(): string | null {
  return (isAppShell() ? readStored() : readCookie(APP_LINK_COOKIES.link)) || null;
}

/** The link waiting here, or null. */
export function readWaitingAppLink(): WaitingAppLink | null {
  const address = readAddress();
  const link = readOpenLink(address);
  return address && link ? { address, link } : null;
}

/** That link was followed. One that arrived in the meantime stays. */
export function clearWaitingAppLink({ address }: WaitingAppLink): void {
  if (readAddress() !== address) return;
  if (!isAppShell()) {
    writeAppLinkCookie(APP_LINK_COOKIES.link, '', 0);
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was kept where nothing can be removed.
  }
}

/**
 * Take in a link the shell handed over. The download's id is kept for the sign-up at once, before anyone signs in. A
 * bare link asks for nothing more, so it never replaces one that does: the first launch's hand-off returns a bare one
 * while the link that started the app may still wait. Answers whether the address asked for anything: a phone hands over
 * every address it was opened with, a sign-in's return included.
 */
export function receiveAppLink(address: string): boolean {
  const link = readOpenLink(address);
  if (link?.download) storeDownloadId(link.download);
  if (!link?.address) return !!link?.download;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ address, until: Date.now() + APP_LINK_WAIT_SECONDS * 1000 }),
    );
  } catch (error) {
    console.error('[App links] the link could not be kept:', error);
    return true;
  }
  for (const callback of arrived) callback();
  return true;
}
