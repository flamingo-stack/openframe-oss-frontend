/**
 * The server's last answer on this device was "no setup for this user". Decides only what the landing page draws
 * while the answer is read again (its skeleton, or nothing); where the session goes is always the server's answer.
 */

const KEY_PREFIX = 'openframe:setup-done:';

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
