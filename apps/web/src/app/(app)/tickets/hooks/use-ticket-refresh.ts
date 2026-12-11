'use client';

import { type RefObject, useCallback, useEffect, useRef } from 'react';

/** How long after a change the ticket is read again. */
export const TICKET_REREAD_MS = 1_000;

interface UseTicketRefreshOptions {
  /** The ticket's dialog: a change waiting for its second read is dropped when the page moves to another one. */
  dialogId: string | null;
  /** The ticket is in direct mode as far as this page knows. */
  isDirectMode: boolean;
  /** Reads the ticket again. */
  onTicketChanged: () => void;
  /** The chat engine's history reread. */
  reloadThread: RefObject<(() => void) | undefined>;
}

interface TicketRefreshRequest {
  /** The thread may lack a row: a card a direct chat's live tail leaves out, a message sent while a page was read. */
  rereadThread: boolean;
}

/**
 * The page's answer to a change of its ticket made elsewhere (a customer's email reopened it, the assistant resolved
 * it): the ticket is read now and once more after {@link TICKET_REREAD_MS}. The second read is needed because the
 * ai-agent reads from secondary replicas, and saves a card's row after it published its chunk.
 *
 * The thread is read again only in direct mode, where the engine drops a ticket event instead of drawing its card. In
 * an AI chat the card is drawn live, and a reread would replace the turn the assistant is still streaming.
 */
export function useTicketRefresh({ dialogId, isDirectMode, onTicketChanged, reloadThread }: UseTicketRefreshOptions) {
  const latest = useRef({ isDirectMode, onTicketChanged });
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; rereadThread: boolean } | null>(null);
  useEffect(() => {
    latest.current = { isDirectMode, onTicketChanged };
  });
  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = null;
    },
    [dialogId],
  );

  return useCallback(
    (request: TicketRefreshRequest) => {
      latest.current.onTicketChanged();
      if (pending.current) clearTimeout(pending.current.timer);
      const rereadThread = request.rereadThread || !!pending.current?.rereadThread;
      const timer = setTimeout(() => {
        pending.current = null;
        latest.current.onTicketChanged();
        if (rereadThread && latest.current.isDirectMode) reloadThread.current?.();
      }, TICKET_REREAD_MS);
      pending.current = { timer, rereadThread };
    },
    [reloadThread],
  );
}
