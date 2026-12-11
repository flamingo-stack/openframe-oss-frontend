'use client';

import {
  emailMessageIdOf,
  type FetchDialogMessagesParams,
  type FetchDialogMessagesResult,
  readHoldingEmails,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { OWNER_TYPE } from '../constants';

interface UseLiveEmailRereadOptions {
  /** Email-to-ticket is on: an email is drawn as an email. */
  enabled: boolean;
  /** The dialog the live tail delivers to. */
  dialogId: string | null;
  /** Reads one history page, emails with their envelope. The same function on every render. */
  read: (params: FetchDialogMessagesParams) => Promise<FetchDialogMessagesResult>;
  /** The chat engine's history reread. */
  reloadThread: RefObject<(() => void) | undefined>;
  /** An email arrived: it may carry files, and change how the ticket is answered. */
  onEmailArrived: () => void;
}

/** The stored message's id when a raw live chunk is an email someone sent to the ticket. */
export function inboundEmailIdOf(raw: unknown): string | null {
  const id = emailMessageIdOf(raw);
  return id && (raw as { ownerType?: unknown }).ownerType === OWNER_TYPE.EMAIL ? id : null;
}

/**
 * The thread read again when an email arrives while the ticket is open. Its live chunk has the text and the message's
 * id, not the envelope, so the engine draws a plain chat bubble; the stored message makes it the email it is. The first
 * page read after it waits until it holds the email (`readHoldingEmails`), because the history may be read from a
 * replica that does not have the message yet; a page without it would take the bubble out of the thread.
 *
 * A technician's reply by email is left alone: its chunk goes out while the reply is still being sent, and no chunk
 * follows when it has gone, so a reread would leave it under "Sending" on every other page that shows the ticket.
 *
 * Both functions keep their identity, which the engine reads by.
 */
export function useLiveEmailReread({
  enabled,
  dialogId,
  read,
  reloadThread,
  onEmailArrived,
}: UseLiveEmailRereadOptions) {
  const latest = useRef({ enabled, dialogId, onEmailArrived });
  useEffect(() => {
    latest.current = { enabled, dialogId, onEmailArrived };
  });
  // The emails the live tail drew, by dialog, until a first page of that dialog was read. A dialog that is left is
  // forgotten: opened again, its history has them by then.
  const awaited = useRef(new Map<string, Set<string>>());
  useEffect(() => {
    const emails = awaited.current;
    return () => {
      if (dialogId) emails.delete(dialogId);
    };
  }, [dialogId]);
  const rereadQueued = useRef(false);

  const transformChunk = useCallback(
    (raw: unknown): unknown => {
      const { enabled: emailOn, dialogId: openDialog } = latest.current;
      const emailId = emailOn && openDialog ? inboundEmailIdOf(raw) : null;
      if (!emailId || !openDialog) return raw;
      const ids = awaited.current.get(openDialog) ?? new Set<string>();
      awaited.current.set(openDialog, ids.add(emailId));
      // Queued behind the chunk itself: one reread serves every email of a burst.
      if (!rereadQueued.current) {
        rereadQueued.current = true;
        queueMicrotask(() => {
          rereadQueued.current = false;
          reloadThread.current?.();
          latest.current.onEmailArrived();
        });
      }
      return raw;
    },
    [reloadThread],
  );

  const fetchDialogMessages = useCallback(
    async (params: FetchDialogMessagesParams): Promise<FetchDialogMessagesResult> => {
      const waiting = params.cursor === undefined ? awaited.current.get(params.dialogId) : undefined;
      const ids = [...(waiting ?? [])];
      const page = await readHoldingEmails(read, params, ids);
      for (const id of ids) waiting?.delete(id);
      if (waiting?.size === 0 && awaited.current.get(params.dialogId) === waiting)
        awaited.current.delete(params.dialogId);
      return page;
    },
    [read],
  );

  return { transformChunk, fetchDialogMessages };
}
