/**
 * Mingo's chat files over the ai-agent's REST API: what each call sends, how the backend's statuses and refusals read
 * on a tile, the draft a removed file drops and the links a sent file opens with. A send's refusals are read by the lib
 * (`openFrameSendRefusalsOf`), pinned where Mingo hands them to the tray (`use-mingo-attachments.test.tsx`).
 */
import { OpenFrameAttachmentUploadError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_FILE_REQUEST_TIMEOUT_MS } from '../../tickets/constants';
import {
  createMingoAttachmentUploader,
  fetchMingoAttachmentDownloadUrl,
  fetchMingoAttachmentPreviewUrl,
  mingoAttachmentErrorOf,
  mingoAttachmentStatusOf,
} from './mingo-attachment-uploader';

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: api }));

const signal = new AbortController().signal;
const FILE = { name: 'disk.log', mediaType: 'text/plain', size: 2048 };

beforeEach(() => {
  api.post.mockReset();
  api.get.mockReset();
  api.delete.mockReset();
});

describe('createUpload', () => {
  it("asks for the open dialog's upload URL and returns the server's id, URL and signed headers", async () => {
    api.post.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        attachment: { id: 'att_1', fileName: 'disk.log' },
        uploadUrl: 'https://storage/put',
        headers: { 'Content-Type': 'text/plain' },
      },
    });
    const target = await createMingoAttachmentUploader('d-1').createUpload(FILE, signal);

    expect(api.post).toHaveBeenCalledWith(
      '/chat/api/v1/chat-attachments',
      { fileName: 'disk.log', contentType: 'text/plain', fileSize: 2048, chatType: 'ADMIN_AI_CHAT', dialogId: 'd-1' },
      { signal },
    );
    expect(target).toEqual({
      attachmentId: 'att_1',
      uploadUrl: 'https://storage/put',
      uploadHeaders: { 'Content-Type': 'text/plain' },
    });
  });

  it('sends no dialog for a chat not created yet, and no headers when the URL was signed with none', async () => {
    api.post.mockResolvedValue({ ok: true, status: 200, data: { attachment: { id: 'att_1' }, uploadUrl: 'u' } });
    const target = await createMingoAttachmentUploader(null).createUpload(FILE, signal);

    expect(api.post.mock.calls[0][1]).not.toHaveProperty('dialogId');
    expect(target).toEqual({ attachmentId: 'att_1', uploadUrl: 'u' });
  });

  it("names the backend's refusal on the tile, and an unknown one as a failed upload", async () => {
    api.post.mockResolvedValueOnce({ ok: false, status: 400, data: { code: 'CHAT_LIMIT' }, error: 'Chat limit' });
    await expect(createMingoAttachmentUploader('d-1').createUpload(FILE, signal)).rejects.toMatchObject({
      name: 'OpenFrameAttachmentUploadError',
      code: 'CHAT_LIMIT',
    });

    api.post.mockResolvedValueOnce({ ok: false, status: 500, error: 'Request failed with status 500' });
    await expect(createMingoAttachmentUploader('d-1').createUpload(FILE, signal)).rejects.toMatchObject({
      code: 'UPLOAD_FAILED',
    });
  });

  it('reads an invalid file at create (an empty file, a bad name) as a failed upload, not as unreadable content', async () => {
    api.post.mockResolvedValueOnce({ ok: false, status: 400, data: { code: 'INVALID_ATTACHMENT' } });
    await expect(createMingoAttachmentUploader('d-1').createUpload(FILE, signal)).rejects.toMatchObject({
      code: 'UPLOAD_FAILED',
    });
  });

  it('fails an answer without an id or a URL', async () => {
    api.post.mockResolvedValue({ ok: true, status: 200, data: { attachment: { id: 'att_1' } } });
    await expect(createMingoAttachmentUploader('d-1').createUpload(FILE, signal)).rejects.toBeInstanceOf(
      OpenFrameAttachmentUploadError,
    );
  });
});

describe('completeUpload', () => {
  const answered = (data: unknown) => api.post.mockResolvedValueOnce({ ok: true, status: 200, data });
  const complete = (attachmentId: string) => createMingoAttachmentUploader('d-1').completeUpload(attachmentId, signal);

  it('tells the server the bytes are up, waiting as long as its check of a whole file takes', async () => {
    // The server checked the file while it answered: ready, with its estimate, and no status read needed.
    answered({
      attachmentId: 'att/1',
      status: 'READY',
      attachment: {
        id: 'att/1',
        fileName: 'disk.log',
        contentType: 'text/plain',
        fileSize: 2048,
        estimatedTokens: 640,
      },
    });
    await expect(complete('att/1')).resolves.toEqual({ attachmentId: 'att/1', state: 'ready', tokenEstimate: 640 });
    expect(api.post).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/att%2F1/complete', undefined, {
      signal,
      timeoutMs: CHAT_FILE_REQUEST_TIMEOUT_MS,
    });
    expect(CHAT_FILE_REQUEST_TIMEOUT_MS).toBeGreaterThan(30_000);
  });

  it('answers a file still being checked as not final, so the lib reads its status until it is', async () => {
    answered({ attachmentId: 'att_3', status: 'SCANNING' });
    await expect(complete('att_3')).resolves.toEqual({ attachmentId: 'att_3', state: 'scanning' });

    answered({ attachmentId: 'att_3', status: 'UPLOADING' });
    await expect(complete('att_3')).resolves.toEqual({ attachmentId: 'att_3', state: 'uploading' });
  });

  it('answers a failed file with the reason its tile shows, and an empty answer as none', async () => {
    answered({ attachmentId: 'att_4', status: 'FAILED', errorCode: 'TYPE_NOT_ALLOWED' });
    await expect(complete('att_4')).resolves.toEqual({
      attachmentId: 'att_4',
      state: 'failed',
      error: 'TYPE_NOT_ALLOWED',
    });

    answered({ attachmentId: 'att_4', status: 'FAILED', errorCode: 'INVALID_ATTACHMENT' });
    await expect(complete('att_4')).resolves.toMatchObject({ state: 'failed', error: 'UNREADABLE' });

    // The server's own codes for a file it could not read and for one with more text than it takes.
    answered({ attachmentId: 'att_4', status: 'FAILED', errorCode: 'UNREADABLE' });
    await expect(complete('att_4')).resolves.toMatchObject({ state: 'failed', error: 'UNREADABLE' });
    answered({ attachmentId: 'att_4', status: 'FAILED', errorCode: 'TEXT_TOO_LONG' });
    await expect(complete('att_4')).resolves.toMatchObject({ state: 'failed', error: 'TEXT_TOO_LONG' });

    answered(undefined);
    await expect(complete('att_5')).resolves.toBeUndefined();
  });

  it("throws the server's refusal, a file it could not read named as unreadable", async () => {
    api.post.mockResolvedValueOnce({ ok: false, status: 400, data: { code: 'TYPE_NOT_ALLOWED' } });
    await expect(complete('att_2')).rejects.toMatchObject({ code: 'TYPE_NOT_ALLOWED' });

    api.post.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { code: 'INVALID_ATTACHMENT', message: 'Cannot read attachment document', attachmentId: 'att_2' },
      error: 'Cannot read attachment document',
    });
    await expect(complete('att_2')).rejects.toMatchObject({
      name: 'OpenFrameAttachmentUploadError',
      code: 'UNREADABLE',
    });

    api.post.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { code: 'TEXT_TOO_LONG', message: 'Attachment text is too long', attachmentId: 'att_2' },
      error: 'Attachment text is too long',
    });
    await expect(complete('att_2')).rejects.toMatchObject({ code: 'TEXT_TOO_LONG' });

    // The server no longer holds the draft: the file has to be attached again.
    api.post.mockResolvedValueOnce({ ok: false, status: 404, data: { code: 'NOT_FOUND', attachmentId: 'att_2' } });
    await expect(complete('att_2')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('throws a file the scan found malware in as blocked', async () => {
    api.post.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { code: 'MALWARE_DETECTED', attachmentId: 'att_2' },
    });
    await expect(complete('att_2')).rejects.toMatchObject({ name: 'OpenFrameAttachmentUploadError', code: 'BLOCKED' });
  });
});

describe('deleteUpload', () => {
  it('drops the draft on the server, and throws when it is not dropped', async () => {
    const { deleteUpload } = createMingoAttachmentUploader('d-1');
    api.delete.mockResolvedValueOnce({ ok: true, status: 204 });
    await deleteUpload?.('att/1');
    expect(api.delete).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/att%2F1');

    api.delete.mockResolvedValueOnce({ ok: false, status: 500, error: 'boom' });
    await expect(deleteUpload?.('att_2')).rejects.toThrow('boom');
  });
});

describe('getStatuses', () => {
  it('reads every waiting file in one call, with its state, error and token estimate', async () => {
    api.post.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        { attachmentId: 'att_1', status: 'READY', attachment: { id: 'att_1', estimatedTokens: 512 } },
        { attachmentId: 'att_2', status: 'SCANNING' },
        { attachmentId: 'att_3', status: 'FAILED', errorCode: 'TOO_LARGE' },
        { attachmentId: 'att_4', status: 'SOMETHING_NEW' },
        // A failed row is the server's check of the file itself: one it could not read is unreadable.
        { attachmentId: 'att_5', status: 'FAILED', errorCode: 'INVALID_ATTACHMENT' },
      ],
    });
    const statuses = await createMingoAttachmentUploader('d-1').getStatuses(['att_1', 'att_2', 'att_3'], signal);

    expect(api.post).toHaveBeenCalledWith(
      '/chat/api/v1/chat-attachments/status',
      { attachmentIds: ['att_1', 'att_2', 'att_3'] },
      { signal },
    );
    expect(statuses).toEqual([
      { attachmentId: 'att_1', state: 'ready', tokenEstimate: 512 },
      { attachmentId: 'att_2', state: 'scanning' },
      { attachmentId: 'att_3', state: 'failed', error: 'TOO_LARGE' },
      { attachmentId: 'att_5', state: 'failed', error: 'UNREADABLE' },
    ]);
  });

  it('distinguishes a file blocked by the scan from a failed scan', async () => {
    api.post.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        { attachmentId: 'blocked', status: 'FAILED', errorCode: 'MALWARE_DETECTED' },
        { attachmentId: 'unavailable', status: 'FAILED', errorCode: 'MALWARE_SCAN_FAILED' },
      ],
    });

    const statuses = await createMingoAttachmentUploader('d-1').getStatuses(['blocked', 'unavailable'], signal);

    expect(statuses).toEqual([
      { attachmentId: 'blocked', state: 'failed', error: 'BLOCKED' },
      { attachmentId: 'unavailable', state: 'failed', error: 'UPLOAD_FAILED' },
    ]);
  });

  it('throws a failed read, which the lib retries', async () => {
    api.post.mockResolvedValue({ ok: false, status: 503, error: 'Request failed with status 503' });
    await expect(createMingoAttachmentUploader('d-1').getStatuses(['att_1'], signal)).rejects.toThrow('503');
  });
});

describe('the backend codes', () => {
  it('keeps the ones a tile names and reads the rest as a failed upload', () => {
    expect(mingoAttachmentErrorOf('MESSAGE_LIMIT')).toBe('MESSAGE_LIMIT');
    expect(mingoAttachmentErrorOf('BLOCKED')).toBe('BLOCKED');
    expect(mingoAttachmentErrorOf('TEXT_TOO_LONG')).toBe('TEXT_TOO_LONG');
    expect(mingoAttachmentErrorOf('NOT_FOUND')).toBe('NOT_FOUND');
    expect(mingoAttachmentErrorOf('UNREADABLE')).toBe('UNREADABLE');
    expect(mingoAttachmentErrorOf('CONTEXT_LIMIT')).toBe('UPLOAD_FAILED');
    expect(mingoAttachmentErrorOf('INVALID_ATTACHMENT')).toBe('UPLOAD_FAILED');
    expect(mingoAttachmentErrorOf(undefined)).toBe('UPLOAD_FAILED');
    expect(mingoAttachmentStatusOf({ status: 'READY' })).toBeUndefined();
    expect(mingoAttachmentStatusOf({ attachmentId: 'a', status: 'FAILED' })).toEqual({
      attachmentId: 'a',
      state: 'failed',
      error: 'UPLOAD_FAILED',
    });
  });
});

describe('fetchMingoAttachmentDownloadUrl', () => {
  it("is the file's signed URL, and an error without one", async () => {
    api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { downloadUrl: 'https://storage/get' } });
    await expect(fetchMingoAttachmentDownloadUrl('att_1')).resolves.toBe('https://storage/get');
    expect(api.get).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/att_1/download');

    api.get.mockResolvedValueOnce({ ok: false, status: 404, error: 'Not found' });
    await expect(fetchMingoAttachmentDownloadUrl('att_1')).rejects.toThrow('Not found');
  });
});

describe('fetchMingoAttachmentPreviewUrl', () => {
  it("is the file's signed inline link, and an error without one", async () => {
    api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { previewUrl: 'https://storage/inline' } });
    await expect(fetchMingoAttachmentPreviewUrl('att/1')).resolves.toBe('https://storage/inline');
    expect(api.get).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/att%2F1/preview');

    api.get.mockResolvedValueOnce({ ok: false, status: 400, error: 'Type not allowed' });
    await expect(fetchMingoAttachmentPreviewUrl('att_1')).rejects.toThrow('Type not allowed');

    api.get.mockResolvedValueOnce({ ok: true, status: 200, data: {} });
    await expect(fetchMingoAttachmentPreviewUrl('att_1')).rejects.toThrow('Could not open the file');
  });
});
