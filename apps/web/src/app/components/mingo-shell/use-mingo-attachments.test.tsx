/**
 * `useMingoAttachments`: the composer's files only while `mingo-chat-attachments` is on, the uploader for the open
 * dialog, the files the thread already holds, the ready files a send takes, a failed send's files back with the file
 * the server refused (or, when no file comes back refused, the server's reason under the tray), the tray emptied on
 * another conversation, and how a sent file opens (`useSentChatFiles`).
 */
import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { OpenFrameChatAttachments } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useMingoAttachments } from './use-mingo-attachments';

const fake = vi.hoisted(() => ({
  /** What the lib's upload hook was given last. */
  options: null as {
    uploader: { dialogId: string | null };
    chatAttachmentIds: readonly string[];
    dialogAttachmentCount?: number | null;
  } | null,
  takeForSend: vi.fn(),
  clear: vi.fn(),
  restore: vi.fn(),
  addFiles: vi.fn(),
  remove: vi.fn(),
  openAttachment: vi.fn(),
  resolvePreview: vi.fn(),
  notice: undefined as string | undefined,
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useOpenFrameAttachmentUploads: (options: typeof fake.options) => {
    fake.options = options;
    return {
      items: [{ id: 'tray-1', name: 'disk.log', size: 2048, state: 'ready' }],
      addFiles: fake.addFiles,
      remove: fake.remove,
      takeForSend: fake.takeForSend,
      restore: fake.restore,
      clear: fake.clear,
      chatFileCount: options?.chatAttachmentIds.length ?? 0,
      notice: fake.notice,
    };
  },
}));
vi.mock('@/app/(app)/mingo/attachments/mingo-attachment-uploader', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createMingoAttachmentUploader: (dialogId: string | null) => ({ dialogId }),
}));
vi.mock('@/app/(app)/mingo/attachments/use-sent-chat-files', () => ({
  useSentChatFiles: () => ({ onOpenAttachment: fake.openAttachment, resolveAttachmentPreview: fake.resolvePreview }),
}));

type State = Parameters<typeof useMingoAttachments>[0];

const sent = (...ids: string[]) => ({
  id: `m-${ids.join('-')}`,
  role: 'user' as const,
  parts: [],
  metadata: { openframeAttachments: ids.map(id => ({ id, name: id, mediaType: 'text/plain' })) },
});

let container: HTMLDivElement;
let root: Root;
const last: { value: OpenFrameChatAttachments | undefined } = { value: undefined };

function Probe({ state }: { state: State }) {
  const files = useMingoAttachments(state);
  useEffect(() => {
    last.value = files;
  });
  return null;
}

function render(state: State) {
  act(() => root.render(<Probe state={state} />));
}

function flag(enabled: boolean) {
  act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled }]));
}

beforeEach(() => {
  vi.clearAllMocks();
  fake.options = null;
  fake.notice = undefined;
  last.value = undefined;
  useFeatureFlagsStore.getState().reset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useMingoAttachments', () => {
  it('gives the composer nothing until the flag says on', () => {
    render({ activeDialogId: 'd-1', messages: [] });
    expect(last.value).toBeUndefined();
    flag(false);
    expect(last.value).toBeUndefined();
    flag(true);
    expect(last.value).toMatchObject({ chatFileCount: 0, items: [{ id: 'tray-1' }] });
    expect(last.value?.profile.maxFilesPerChat).toBeGreaterThan(0);
  });

  it("uploads into the open dialog, or a chat not created yet, and counts the thread's files", () => {
    flag(true);
    render({ activeDialogId: null, messages: [] });
    expect(fake.options?.uploader).toEqual({ dialogId: null });

    // A failed send's row and its resend's row carry the same file: it is one of the chat's files.
    render({ activeDialogId: 'd-2', messages: [sent('a', 'b'), sent('c'), sent('c')] });
    expect(fake.options?.uploader).toEqual({ dialogId: 'd-2' });
    expect(fake.options?.chatAttachmentIds).toEqual(['a', 'b', 'c']);
    expect(last.value?.chatFileCount).toBe(3);
  });

  it("counts the whole chat's files by the record's count, and by the thread alone without one", () => {
    flag(true);
    // The record's count covers the pages not loaded yet.
    render({ activeDialogId: 'd-1', activeDialog: { id: 'd-1', title: 'Disk', attachmentCount: 17 }, messages: [] });
    expect(fake.options?.dialogAttachmentCount).toBe(17);

    // Not read yet, a record without the field (the flag off when it was read), a new chat.
    render({ activeDialogId: 'd-1', activeDialog: { id: 'd-1', title: 'Disk' }, messages: [] });
    expect(fake.options?.dialogAttachmentCount).toBeNull();
    render({ activeDialogId: 'd-1', activeDialog: null, messages: [] });
    expect(fake.options?.dialogAttachmentCount).toBeNull();
    render({ activeDialogId: null, messages: [] });
    expect(fake.options?.dialogAttachmentCount).toBeNull();
  });

  it('empties the tray when the composer moves to another conversation', () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    last.value?.onComposerReset?.();
    expect(fake.clear).toHaveBeenCalledTimes(1);
  });

  it('hands a send the ready files under their server ids, and passes adds and removes to the tray', () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    fake.takeForSend.mockReturnValue([
      {
        attachmentId: 'att_1',
        item: { id: 'tray-1', name: 'disk.log', size: 2048, state: 'ready', mediaType: 'text/plain' },
      },
    ]);

    expect(last.value?.onMessageSend?.('see attached')).toEqual([
      { id: 'att_1', name: 'disk.log', mediaType: 'text/plain', size: 2048 },
    ]);
    const file = new File(['x'], 'x.txt');
    last.value?.onAddFiles([file]);
    last.value?.onRemove('tray-1');
    expect(fake.addFiles).toHaveBeenCalledWith([file]);
    expect(fake.remove).toHaveBeenCalledWith('tray-1');
  });

  it("puts a failed send's files back, the one the server refused named with its code", () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    const files = [
      { id: 'att_1', name: 'kept.log', mediaType: 'text/plain' },
      { id: 'att_2', name: 'gone.log', mediaType: 'text/plain' },
    ];
    const refusal = new MingoUserError([{ message: 'Attachment not found', code: 'NOT_FOUND', attachmentId: 'att_2' }]);

    last.value?.onMessageSendFailed?.(files, refusal);
    // The tile says why: no word under the tray.
    expect(fake.restore).toHaveBeenCalledWith(files, new Map([['att_2', 'NOT_FOUND']]), undefined);

    // At send, INVALID_ATTACHMENT is also another chat's file or a storage failure: a failed upload, not "damaged".
    const invalid = new MingoUserError([
      { message: 'Unable to prepare attachment', code: 'INVALID_ATTACHMENT', attachmentId: 'att_1' },
    ]);
    last.value?.onMessageSendFailed?.(files, invalid);
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map([['att_1', 'UPLOAD_FAILED']]), undefined);

    // A failure that names no file brings them all back ready; the thread's error row says what happened.
    last.value?.onMessageSendFailed?.(files, new Error('network'));
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map(), undefined);
  });

  it('says under the tray why the server refused the message as a whole, in its words', () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    const files = [{ id: 'att_1', name: 'big.pdf', mediaType: 'application/pdf' }];
    const contextLimit = new MingoUserError([
      { message: 'Files do not fit the remaining chat context', code: 'CONTEXT_LIMIT' },
    ]);

    last.value?.onMessageSendFailed?.(files, contextLimit);
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map(), 'Files do not fit the remaining chat context');

    // With a refusal that names a file beside it, the file's tile says it instead.
    const both = new MingoUserError([
      { message: 'Files do not fit the remaining chat context', code: 'CONTEXT_LIMIT' },
      { message: 'Attachment is not ready', code: 'NOT_READY', attachmentId: 'att_1' },
    ]);
    last.value?.onMessageSendFailed?.(files, both);
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map([['att_1', 'UPLOAD_FAILED']]), undefined);

    // A refusal that is not a check of the message's files may come after the message was stored: its row stays.
    const afterSave = new MingoUserError([{ message: 'The assistant could not start', code: 'AI_ERROR' }]);
    last.value?.onMessageSendFailed?.(files, afterSave);
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map(), undefined);
  });

  it('brings back ready a file the server could not read this time, and says why under the tray', () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    const files = [{ id: 'att_1', name: 'disk.log', mediaType: 'text/plain' }];
    const passing = new MingoUserError([
      { message: 'Attachment parser is busy. Please try again.', code: 'UPLOAD_FAILED', attachmentId: 'att_1' },
    ]);

    last.value?.onMessageSendFailed?.(files, passing);
    // Ready again, so the next Send tries it: the reason goes under the tray, not on a refused tile.
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map(), 'Attachment parser is busy. Please try again.');
  });

  it('says the reason under the tray when the refusal names a file the send did not carry', () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    const files = [{ id: 'att_1', name: 'disk.log', mediaType: 'text/plain' }];
    const elsewhere = new MingoUserError([
      { message: 'Attachment not found', code: 'NOT_FOUND', attachmentId: 'att_9' },
    ]);

    last.value?.onMessageSendFailed?.(files, elsewhere);
    // No tile could show it, so the words go under the tray instead of nowhere.
    expect(fake.restore).toHaveBeenLastCalledWith(files, new Map(), 'Attachment not found');
  });

  it("hands the composer the tray's notice", () => {
    fake.notice = 'Files do not fit the remaining chat context';
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    expect(last.value?.notice).toBe('Files do not fit the remaining chat context');
  });

  it("opens a sent file, and draws a sent image's picture, as every chat of these files does", () => {
    flag(true);
    render({ activeDialogId: 'd-1', messages: [] });
    expect(last.value?.onOpenAttachment).toBe(fake.openAttachment);
    expect(last.value?.resolveAttachmentPreview).toBe(fake.resolvePreview);
  });
});
