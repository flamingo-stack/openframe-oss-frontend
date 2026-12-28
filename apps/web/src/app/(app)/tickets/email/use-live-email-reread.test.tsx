/**
 * An email that arrives while the ticket is open: its live chunk draws a plain bubble, so the thread is read again once
 * per burst, and that read waits until the stored email is in the page. The chunk itself goes on to the engine as it came.
 */

import type { FetchDialogMessagesResult } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLiveEmailReread } from './use-live-email-reread';

const read = vi.fn();
const reloadHistory = vi.fn();
const onEmailArrived = vi.fn();
const seen: { live: ReturnType<typeof useLiveEmailReread> | null } = { live: null };

interface ProbeProps {
  enabled: boolean;
  dialogId: string | null;
}

function Probe({ enabled, dialogId }: ProbeProps) {
  const reloadThread = useRef<(() => void) | undefined>(reloadHistory);
  const reread = useLiveEmailReread({
    enabled,
    dialogId,
    read,
    reloadThread,
    onEmailArrived: () => onEmailArrived(dialogId),
  });
  useEffect(() => {
    seen.live = reread;
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  seen.live = null;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

function render({ enabled = true, dialogId = 'dialog-1' }: Partial<ProbeProps> = {}) {
  act(() => root.render(<Probe enabled={enabled} dialogId={dialogId} />));
}

function live() {
  if (!seen.live) throw new Error('the probe has not rendered');
  return seen.live;
}

const emailChunk = (messageId: string, ownerType = 'EMAIL') => ({
  type: 'DIRECT_MESSAGE',
  channel: 'EMAIL',
  ownerType,
  messageId,
  text: 'Hello',
});

async function arrive(...chunks: unknown[]) {
  for (const chunk of chunks) live().transformChunk(chunk);
  await Promise.resolve();
}

const pageOf = (...ids: string[]): FetchDialogMessagesResult => ({
  messages: ids.map(id => ({ id, createdAt: '2026-12-10T00:00:00Z' })),
  nextCursor: null,
});

const FIRST_PAGE = { dialogId: 'dialog-1', limit: 50 };
const ALL_WAITS_MS = 4_250;

describe('useLiveEmailReread: an arriving email', () => {
  it('reads the thread and the ticket again once for a burst', async () => {
    render();
    await arrive(emailChunk('m-1'), emailChunk('m-2'));
    expect(reloadHistory).toHaveBeenCalledTimes(1);
    expect(onEmailArrived).toHaveBeenCalledTimes(1);

    await arrive(emailChunk('m-3'));
    expect(reloadHistory).toHaveBeenCalledTimes(2);
  });

  it('hands the chunk on as it came', () => {
    render();
    const chunk = emailChunk('m-1');
    expect(live().transformChunk(chunk)).toBe(chunk);
    expect(chunk).toEqual(emailChunk('m-1'));
  });

  it.each([
    ['a chat message', {}, { type: 'DIRECT_MESSAGE', ownerType: 'CLIENT', text: 'Hi' }],
    ["a technician's reply by email, published while it is still being sent", {}, emailChunk('m-1', 'ADMIN')],
    ['an email while email-to-ticket is off', { enabled: false }, emailChunk('m-1')],
    ['an email while no dialog is open', { dialogId: null }, emailChunk('m-1')],
  ])('leaves the thread alone on %s', async (_name, props, chunk) => {
    render(props);
    await arrive(chunk);
    expect(reloadHistory).not.toHaveBeenCalled();
    expect(onEmailArrived).not.toHaveBeenCalled();
  });

  it('keeps both functions the same from render to render, and follows the open dialog', async () => {
    render();
    const before = live();
    render({ dialogId: 'dialog-2' });
    expect(live().transformChunk).toBe(before.transformChunk);
    expect(live().fetchDialogMessages).toBe(before.fetchDialogMessages);

    await arrive(emailChunk('m-1'));
    expect(onEmailArrived).toHaveBeenCalledWith('dialog-2');
    read.mockResolvedValue(pageOf());
    await live().fetchDialogMessages(FIRST_PAGE);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('useLiveEmailReread: the page read after it', () => {
  it('is read again until it holds the email, and the next one is not held', async () => {
    render();
    await arrive(emailChunk('m-1'));
    read.mockResolvedValueOnce(pageOf('m-0')).mockResolvedValueOnce(pageOf('m-0', 'm-1'));
    const page = live().fetchDialogMessages(FIRST_PAGE);
    await vi.advanceTimersByTimeAsync(ALL_WAITS_MS);
    await expect(page).resolves.toEqual(pageOf('m-0', 'm-1'));
    expect(read).toHaveBeenCalledTimes(2);

    read.mockResolvedValue(pageOf('m-0'));
    await live().fetchDialogMessages(FIRST_PAGE);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('is taken as it is after the last wait', async () => {
    render();
    await arrive(emailChunk('m-1'));
    read.mockResolvedValue(pageOf('m-0'));
    const page = live().fetchDialogMessages(FIRST_PAGE);
    await vi.advanceTimersByTimeAsync(ALL_WAITS_MS);
    await expect(page).resolves.toEqual(pageOf('m-0'));
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('is read once when it is an older page', async () => {
    render();
    await arrive(emailChunk('m-1'));
    read.mockResolvedValue(pageOf('m-0'));
    await live().fetchDialogMessages({ ...FIRST_PAGE, cursor: 'older' });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting for the email after a read that failed', async () => {
    render();
    await arrive(emailChunk('m-1'));
    read.mockRejectedValueOnce(new Error('No answer.'));
    await expect(live().fetchDialogMessages(FIRST_PAGE)).rejects.toThrow('No answer.');

    read.mockResolvedValueOnce(pageOf('m-0')).mockResolvedValueOnce(pageOf('m-0', 'm-1'));
    const page = live().fetchDialogMessages(FIRST_PAGE);
    await vi.advanceTimersByTimeAsync(ALL_WAITS_MS);
    await expect(page).resolves.toEqual(pageOf('m-0', 'm-1'));
  });

  it('does not wait, in a ticket opened again, for an email that arrived before it was left', async () => {
    render();
    await arrive(emailChunk('m-1'));
    render({ dialogId: 'dialog-2' });
    render();
    read.mockResolvedValue(pageOf('m-0'));
    await live().fetchDialogMessages(FIRST_PAGE);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
