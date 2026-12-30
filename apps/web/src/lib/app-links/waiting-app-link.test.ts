import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ app: true }));
vi.mock('../platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isAppShell: () => shell.app,
}));
const storeDownloadId = vi.hoisted(() => vi.fn());
vi.mock('../registration-attribution', () => ({ storeDownloadId }));

import { clearWaitingAppLink, onAppLinkArrived, readWaitingAppLink, receiveAppLink } from './waiting-app-link';

const PLAYBOOK = 'openframe-console://ai/playbook?name=%2Fdisk-cleanup';
const DOWNLOAD_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

beforeEach(() => {
  shell.app = true;
  storeDownloadId.mockReset();
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  document.cookie = 'of_open=; Max-Age=0; Path=/';
});

describe('a link the shell handed over', () => {
  it('waits through reloads until it was followed, and tells an open app', () => {
    const arrived = vi.fn();
    const stop = onAppLinkArrived(arrived);
    receiveAppLink(PLAYBOOK);
    expect(arrived).toHaveBeenCalledTimes(1);
    const waiting = readWaitingAppLink();
    expect(waiting?.link).toMatchObject({ action: 'ai/playbook', params: { name: '/disk-cleanup' } });
    expect(readWaitingAppLink()).toEqual(waiting);
    if (waiting) clearWaitingAppLink(waiting);
    expect(readWaitingAppLink()).toBeNull();
    stop();
  });

  it('keeps one that arrived while another was followed', () => {
    receiveAppLink(PLAYBOOK);
    const first = readWaitingAppLink();
    receiveAppLink('openframe-console://device/view?id=1');
    if (first) clearWaitingAppLink(first);
    expect(readWaitingAppLink()?.link.action).toBe('device/view');
  });

  it('is gone after a day', () => {
    vi.useFakeTimers();
    receiveAppLink(PLAYBOOK);
    vi.advanceTimersByTime(23 * 60 * 60 * 1000);
    expect(readWaitingAppLink()).not.toBeNull();
    vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    expect(readWaitingAppLink()).toBeNull();
  });

  // The first launch: the link that started the app waits, and the hand-off brings the download's id behind it.
  it('stays when a bare link brings a download id, and the id is kept for the sign-up at once', () => {
    receiveAppLink(PLAYBOOK);
    receiveAppLink(`openframe-console://download?id=${DOWNLOAD_ID}`);
    expect(storeDownloadId).toHaveBeenCalledWith(DOWNLOAD_ID);
    expect(readWaitingAppLink()?.link.action).toBe('ai/playbook');
  });

  it('ignores a sign-in return and a link that asks for nothing we know', () => {
    receiveAppLink('com.openframe.app://auth?devTicket=secret');
    receiveAppLink('openframe-console://ai/playbook?name=delete%20every%20device');
    expect(window.localStorage.length).toBe(0);
  });
});

describe('a link the hub left in the browser', () => {
  it('is read from the cookie, checked again, and cleared once followed', () => {
    shell.app = false;
    document.cookie = `of_open=${encodeURIComponent('https://hub.openframe.ai/open/ticket/view?id=6710f2')}; Path=/`;
    const waiting = readWaitingAppLink();
    expect(waiting?.link).toMatchObject({ action: 'ticket/view', params: { id: '6710f2' } });
    if (waiting) clearWaitingAppLink(waiting);
    expect(readWaitingAppLink()).toBeNull();

    document.cookie = `of_open=${encodeURIComponent('https://evil.example/open/ticket/view?id=1')}; Path=/`;
    expect(readWaitingAppLink()).toBeNull();
  });
});
