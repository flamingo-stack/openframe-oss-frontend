/**
 * When something changed the ticket behind the page: the ticket is read at once and once more after a pause, the
 * thread is read again only in direct mode, and nothing fires for a dialog the page has left.
 */

import { act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TICKET_REREAD_MS, useTicketRefresh } from './use-ticket-refresh';

const onTicketChanged = vi.fn();
const reloadHistory = vi.fn();
const seen: { refreshTicket: ReturnType<typeof useTicketRefresh> | null } = { refreshTicket: null };

function Probe({ dialogId, isDirectMode }: { dialogId: string; isDirectMode: boolean }) {
  const reloadThread = useRef<(() => void) | undefined>(reloadHistory);
  const refreshTicket = useTicketRefresh({ dialogId, isDirectMode, onTicketChanged, reloadThread });
  useEffect(() => {
    seen.refreshTicket = refreshTicket;
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

function render({ dialogId = 'dialog-1', isDirectMode = true } = {}) {
  act(() => root.render(<Probe dialogId={dialogId} isDirectMode={isDirectMode} />));
}

function refresh(rereadThread: boolean) {
  if (!seen.refreshTicket) throw new Error('the probe has not rendered');
  seen.refreshTicket({ rereadThread });
}

describe('useTicketRefresh', () => {
  it('reads the ticket at once, then again with the thread after the pause', () => {
    render();
    refresh(true);
    expect(onTicketChanged).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TICKET_REREAD_MS - 1);
    expect(onTicketChanged).toHaveBeenCalledTimes(1);
    expect(reloadHistory).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTicketChanged).toHaveBeenCalledTimes(2);
    expect(reloadHistory).toHaveBeenCalledTimes(1);
  });

  it('leaves the thread of an AI chat alone: a reread would replace the turn it is streaming', () => {
    render({ isDirectMode: false });
    refresh(true);
    vi.runAllTimers();
    expect(onTicketChanged).toHaveBeenCalledTimes(2);
    expect(reloadHistory).not.toHaveBeenCalled();
  });

  it('asks whether the chat is direct when the pause ends', () => {
    render({ isDirectMode: true });
    refresh(true);
    render({ isDirectMode: false });
    vi.runAllTimers();
    expect(reloadHistory).not.toHaveBeenCalled();
  });

  it('leaves the thread alone when nobody asked for it', () => {
    render();
    refresh(false);
    vi.runAllTimers();
    expect(onTicketChanged).toHaveBeenCalledTimes(2);
    expect(reloadHistory).not.toHaveBeenCalled();
  });

  it('joins changes within the pause into one second read, with the thread when either asked for it', () => {
    render();
    refresh(true);
    vi.advanceTimersByTime(TICKET_REREAD_MS / 2);
    refresh(false);
    vi.advanceTimersByTime(TICKET_REREAD_MS / 2);
    expect(onTicketChanged).toHaveBeenCalledTimes(2);

    vi.runAllTimers();
    expect(onTicketChanged).toHaveBeenCalledTimes(3);
    expect(reloadHistory).toHaveBeenCalledTimes(1);
  });

  it('does not carry the thread read over to the next change', () => {
    render();
    refresh(true);
    vi.runAllTimers();
    refresh(false);
    vi.runAllTimers();
    expect(reloadHistory).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the page closes', () => act(() => root.render(null))],
    ['another dialog opens', () => render({ dialogId: 'dialog-2' })],
  ])('makes no late read when %s before the pause ends', (_name, leave) => {
    render();
    refresh(true);
    leave();
    vi.runAllTimers();
    expect(onTicketChanged).toHaveBeenCalledTimes(1);
    expect(reloadHistory).not.toHaveBeenCalled();
  });
});
