/**
 * The server's last answer on this device was "no setup for this user". Decides only what the landing page draws
 * while the answer is read again (its skeleton, or nothing); where the session goes is always the server's answer.
 * Server-safe: the root layout (a server component) emits the script.
 */

import { AUTH_STORAGE_KEY } from '@/lib/super-user-seed';

const KEY_PREFIX = 'openframe:setup-done:';

/**
 * Set on `<html>` before paint on a landing page opened by a user this device does not know is past the setup: the
 * server's HTML holds the page's skeleton for everyone, and the stylesheet keeps it off the screen (`globals.css`).
 * The shell removes it once it draws by the same answer itself.
 */
export const SETUP_UNKNOWN_SEED_ATTRIBUTE = 'data-setup-unknown';

/** For the root layout's `<head>`; `paths` are the landing pages' (`landingPaths`), without a trailing slash. */
export function setupUnknownSeedScript(paths: string[]): string {
  return `(function(){try{var p=location.pathname.replace(/\\/+$/,'');if(${JSON.stringify(paths)}.indexOf(p)<0)return;var s=JSON.parse(localStorage.getItem(${JSON.stringify(AUTH_STORAGE_KEY)}));var u=s&&s.state&&s.state.user&&s.state.user.id;if(!u||localStorage.getItem('${KEY_PREFIX}'+u)===null){document.documentElement.setAttribute('${SETUP_UNKNOWN_SEED_ATTRIBUTE}','');}}catch(e){}})();`;
}

export function readSetupDone(userId: string | undefined): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${KEY_PREFIX}${userId}`) !== null;
  } catch {
    return false;
  }
}

export function storeSetupDone(userId: string | undefined, done: boolean): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    if (done) window.localStorage.setItem(`${KEY_PREFIX}${userId}`, '1');
    else window.localStorage.removeItem(`${KEY_PREFIX}${userId}`);
  } catch {
    // Blocked storage: the next load draws nothing until the answer, as on a new device.
  }
}
