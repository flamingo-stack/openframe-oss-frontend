/* oxlint-disable no-new-func -- The test runs the script the root layout puts into <head> the way a browser does. The
 * source is our own constant. */
/** The chat's room before paint: `<html>` is marked only for the stored user, and only when their last answer had no Mingo. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_MINGO_SEED_ATTRIBUTE, noMingoSeedScript, readNoMingo, storeNoMingo } from './no-mingo-seed';
import { AUTH_STORAGE_KEY } from './super-user-seed';

/** Runs what `<head>` runs, for the session the browser kept. */
function seed(stored: string): boolean {
  window.localStorage.setItem(AUTH_STORAGE_KEY, stored);
  // The script is ours, built from constants: what runs in `<head>` runs here.
  new Function(noMingoSeedScript())();
  return document.documentElement.hasAttribute(NO_MINGO_SEED_ATTRIBUTE);
}

const persisted = (user: unknown) => JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 });

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute(NO_MINGO_SEED_ATTRIBUTE);
  vi.restoreAllMocks();
});

describe('noMingoSeedScript', () => {
  it('marks <html> for the user whose last answer had no Mingo', () => {
    storeNoMingo('u-1', true);
    expect(seed(persisted({ id: 'u-1' }))).toBe(true);
  });

  it('marks nothing for the next user of the same browser, nor once the answer has Mingo', () => {
    storeNoMingo('u-1', true);
    expect(seed(persisted({ id: 'u-2' }))).toBe(false);
    storeNoMingo('u-1', false);
    expect(seed(persisted({ id: 'u-1' }))).toBe(false);
  });

  it('marks nothing signed out or over a broken entry', () => {
    storeNoMingo('u-1', true);
    expect(seed(persisted(null))).toBe(false);
    expect(seed('not json')).toBe(false);
  });
});

describe('the kept answer', () => {
  it('is kept per user', () => {
    storeNoMingo('u-1', true);
    expect([readNoMingo('u-1'), readNoMingo('u-2'), readNoMingo(undefined)]).toEqual([true, false, false]);
  });

  it('is "has Mingo" where the browser refuses storage, and refusing breaks nothing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => storeNoMingo('u-1', true)).not.toThrow();
    expect(readNoMingo('u-1')).toBe(false);
  });
});
