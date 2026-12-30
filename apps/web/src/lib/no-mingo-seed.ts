/**
 * The last answer on this device was "this person's role has no Mingo" (RBAC, CU-17tkuw6b73x). It decides only what is
 * drawn while `/me` and the `roles` flag are read again: the shell without the chat, or the chat's loading form. It is
 * never a permission: requests and gates wait for the live answer (`useMingoAccess`). Kept per user, so the next person
 * in the same browser does not start with it, and removed by the first answer that has Mingo.
 * Server-safe: the root layout (a server component) emits the script.
 */

import { AUTH_STORAGE_KEY } from '@/lib/super-user-seed';

const KEY_PREFIX = 'openframe:no-mingo:';

/**
 * Set on `<html>` before paint for such a person: the server's HTML holds the chat for everyone, and the stylesheet
 * keeps its parts off the screen (`globals.css`). The shell keeps the mark in step with what it draws afterwards
 * (`useMingoShell`), as parts of a page may hydrate later than the shell.
 */
export const NO_MINGO_SEED_ATTRIBUTE = 'data-no-mingo';

/**
 * On what is Mingo's in the server's HTML and has a class to give (a button, the dock, the chats list): hidden under
 * {@link NO_MINGO_SEED_ATTRIBUTE} until the page is live and leaves it out.
 */
export const MINGO_PART_CLASS = 'mingo-part';

/** For the root layout's `<head>`: marks `<html>` with {@link NO_MINGO_SEED_ATTRIBUTE} when stored for the stored user. */
export function noMingoSeedScript(): string {
  return `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(AUTH_STORAGE_KEY)}));var u=s&&s.state&&s.state.user&&s.state.user.id;if(u&&localStorage.getItem('${KEY_PREFIX}'+u)!==null){document.documentElement.setAttribute('${NO_MINGO_SEED_ATTRIBUTE}','');}}catch(e){}})();`;
}

export function readNoMingo(userId: string | undefined): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${KEY_PREFIX}${userId}`) !== null;
  } catch {
    return false;
  }
}

export function storeNoMingo(userId: string | undefined, noMingo: boolean): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    if (noMingo) window.localStorage.setItem(`${KEY_PREFIX}${userId}`, '1');
    else window.localStorage.removeItem(`${KEY_PREFIX}${userId}`);
  } catch {
    // Blocked storage: the next load draws the chat's loading form until the answer, as on a new device.
  }
}
