/**
 * Mingo's chat files over the ai-agent's REST API (`/api/v1/chat-attachments`, through the `/chat` gateway): the
 * lib's `OpenFrameAttachmentUploader` (create, complete, status, delete) and the signed links a sent file opens with
 * (its download, and its inline preview). The lib PUTs the bytes to the presigned URL itself; every call here goes
 * through `apiClient` (cookies, bearer, client identity).
 */

import {
  isOpenFrameAttachmentErrorCode,
  isRecord,
  type OpenFrameAttachmentErrorCode,
  type OpenFrameAttachmentServerState,
  type OpenFrameAttachmentServerStatus,
  type OpenFrameAttachmentUploader,
  OpenFrameAttachmentUploadError,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { type ApiResponse, apiClient } from '@/lib/api-client';
import { CHAT_FILE_REQUEST_TIMEOUT_MS, CHAT_TYPE } from '../../tickets/constants';

/** The ai-agent's chat-files resource, as the gateway serves it. */
export const MINGO_CHAT_ATTACHMENTS_PATH = '/chat/api/v1/chat-attachments';

/** `ChatAttachmentReference`. */
interface WireAttachment {
  id?: string | null;
  fileName?: string | null;
  contentType?: string | null;
  fileSize?: number | null;
  estimatedTokens?: number | null;
}

/** `ChatAttachmentUploadResponse`. */
interface WireUploadTarget {
  attachment?: WireAttachment | null;
  uploadUrl?: string | null;
  headers?: Record<string, string> | null;
}

/** `ChatAttachmentStatusResponse`. */
interface WireStatus {
  attachmentId?: string | null;
  status?: string | null;
  attachment?: WireAttachment | null;
  errorCode?: string | null;
}

const STATES: Readonly<Record<string, OpenFrameAttachmentServerState>> = {
  UPLOADING: 'uploading',
  SCANNING: 'scanning',
  READY: 'ready',
  FAILED: 'failed',
};

/**
 * The backend `ChatAttachmentErrorCode`s a tile names differently. Not the whole enum: a code the lib knows passes
 * through as it is, and any other reads as a failed upload.
 */
const CHAT_ATTACHMENT_ERROR_CODE = {
  INVALID_ATTACHMENT: 'INVALID_ATTACHMENT',
  MALWARE_DETECTED: 'MALWARE_DETECTED',
} as const;

/**
 * A backend `ChatAttachmentErrorCode` as the tile shows it: the codes a tile names stay (`TEXT_TOO_LONG` and
 * `NOT_FOUND` among them), the rest (`INVALID_ATTACHMENT`, `NOT_READY`, …) read as a failed upload. Where the code is
 * about the file's content, read it with `mingoContentErrorOf` instead.
 */
export function mingoAttachmentErrorOf(code: unknown): OpenFrameAttachmentErrorCode {
  if (code === CHAT_ATTACHMENT_ERROR_CODE.MALWARE_DETECTED) return 'BLOCKED';
  return isOpenFrameAttachmentErrorCode(code) ? code : 'UPLOAD_FAILED';
}

/**
 * A code from the server's check of the file itself (the complete refusal, a FAILED status row): there
 * `INVALID_ATTACHMENT` means it could not read the file. On create and on a send the same code also covers a bad name,
 * another chat's file or a storage failure, which a failed upload describes better than "damaged".
 */
function mingoContentErrorOf(code: unknown): OpenFrameAttachmentErrorCode {
  return code === CHAT_ATTACHMENT_ERROR_CODE.INVALID_ATTACHMENT ? 'UNREADABLE' : mingoAttachmentErrorOf(code);
}

/** One file's resource (`/{id}`, or one of its actions). */
function attachmentPath(attachmentId: string, action?: 'complete' | 'download' | 'preview'): string {
  const path = `${MINGO_CHAT_ATTACHMENTS_PATH}/${encodeURIComponent(attachmentId)}`;
  return action ? `${path}/${action}` : path;
}

/** The answer's data, or the refusal (`ChatAttachmentErrorResponse`) as the error the tile names. */
function answerOf<T>(response: ApiResponse<T>, errorOf = mingoAttachmentErrorOf): T | undefined {
  if (response.ok) return response.data;
  const refusal: unknown = response.data;
  const code = isRecord(refusal) ? refusal.code : undefined;
  throw new OpenFrameAttachmentUploadError(errorOf(code), response.error);
}

/** One status row as the lib reads it; undefined for a row without an id or a state it knows. */
export function mingoAttachmentStatusOf(row: WireStatus): OpenFrameAttachmentServerStatus | undefined {
  const state = row.status ? STATES[row.status] : undefined;
  if (!row.attachmentId || !state) return undefined;
  const tokens = row.attachment?.estimatedTokens;
  return {
    attachmentId: row.attachmentId,
    state,
    ...(state === 'failed' ? { error: mingoContentErrorOf(row.errorCode) } : {}),
    ...(typeof tokens === 'number' && Number.isFinite(tokens) ? { tokenEstimate: tokens } : {}),
  };
}

/**
 * The uploader for the dialog open now (`dialogId`), or for a chat not created yet (null): the backend binds such a
 * file to the dialog its message is sent in.
 */
export function createMingoAttachmentUploader(dialogId: string | null): OpenFrameAttachmentUploader {
  return {
    createUpload: async ({ name, mediaType, size }, signal) => {
      const target = answerOf(
        await apiClient.post<WireUploadTarget>(
          MINGO_CHAT_ATTACHMENTS_PATH,
          {
            fileName: name,
            contentType: mediaType,
            fileSize: size,
            chatType: CHAT_TYPE.ADMIN,
            ...(dialogId ? { dialogId } : {}),
          },
          { signal },
        ),
      );
      const attachmentId = target?.attachment?.id;
      if (!attachmentId || !target?.uploadUrl) throw new OpenFrameAttachmentUploadError('UPLOAD_FAILED');
      return {
        attachmentId,
        uploadUrl: target.uploadUrl,
        ...(target.headers ? { uploadHeaders: target.headers } : {}),
      };
    },
    // The ai-agent checks the file while it answers, and answers its status: READY (with its token estimate) needs no
    // status read; a file still being checked is read by the lib until it is ready or failed.
    completeUpload: async (attachmentId, signal) => {
      const answer = answerOf(
        await apiClient.post<WireStatus>(attachmentPath(attachmentId, 'complete'), undefined, {
          signal,
          timeoutMs: CHAT_FILE_REQUEST_TIMEOUT_MS,
        }),
        mingoContentErrorOf,
      );
      return mingoAttachmentStatusOf(answer ?? {});
    },
    getStatuses: async (attachmentIds, signal) => {
      const response = await apiClient.post<WireStatus[]>(
        `${MINGO_CHAT_ATTACHMENTS_PATH}/status`,
        { attachmentIds: [...attachmentIds] },
        { signal },
      );
      // A failed read is retried by the lib (three in a row fail the waiting files), so it is a plain error here.
      if (!response.ok) throw new Error(response.error ?? 'Could not read the files’ status');
      return (response.data ?? []).flatMap(row => mingoAttachmentStatusOf(row) ?? []);
    },
    // A staged file left the tray unsent: the server drops the draft and any bytes now. The lib ignores a failure, since
    // an unsent draft expires on its own.
    deleteUpload: async attachmentId => {
      const response = await apiClient.delete(attachmentPath(attachmentId));
      if (!response.ok) throw new Error(response.error ?? 'Could not remove the file');
    },
  };
}

/** A sent file's short-lived download URL. */
export async function fetchMingoAttachmentDownloadUrl(attachmentId: string): Promise<string> {
  const response = await apiClient.get<{ downloadUrl?: string | null }>(attachmentPath(attachmentId, 'download'));
  if (!response.ok || !response.data?.downloadUrl) throw new Error(response.error ?? 'Could not open the file');
  return response.data.downloadUrl;
}

/** A sent file's short-lived inline link: the server serves an image, a PDF or plain text to be shown, not saved. */
export async function fetchMingoAttachmentPreviewUrl(attachmentId: string): Promise<string> {
  const response = await apiClient.get<{ previewUrl?: string | null }>(attachmentPath(attachmentId, 'preview'));
  if (!response.ok || !response.data?.previewUrl) throw new Error(response.error ?? 'Could not open the file');
  return response.data.previewUrl;
}
