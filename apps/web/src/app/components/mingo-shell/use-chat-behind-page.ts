'use client';

import type { UnifiedChatState } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useRef } from 'react';
import { useMingoDialogRowsStore } from '@/app/(app)/mingo/stores/mingo-dialog-rows-store';
import { useManhattanCentreStore } from '@/app/components/manhattan-shell/manhattan-centre-store';
import { readChatBehindPage, writeChatBehindPage } from '@/lib/navigation-sidebar-state';
import { type ComposerRoute, isSheetRoute } from './mingo-dock-route';

/**
 * The longest a restored chat holds the composer while its record has not answered whether it still exists: past it,
 * the chat stays (a record that never answers is a failed read, not a deleted chat) and the composer takes messages
 * again (CU-17tkuw6ft7b).
 */
export const RESTORE_LOCK_MAX_MS = 10_000;

/** Ends the restore: the column and the dock stop drawing a chat on its way, and the composer takes messages. */
function endRestore({ quiet }: { quiet: boolean }): void {
  const store = useManhattanCentreStore.getState();
  if (store.restoringDialogId !== null) store.setRestoringDialogId(null);
  if (store.restorePendingId !== null) store.setRestorePendingId(null);
  // A "not found" leaves the quiet mark to the runner, which clears it once it has passed over the toast.
  if (quiet && store.quietNotFoundId !== null) store.setQuietNotFoundId(null);
}

/**
 * Keeps the chat open behind the pages — the one their "Continue" chip and the sheet
 * show — across a reload of this tab. The selection is the session's and lives in
 * memory, so a reload used to drop it with the chip; now the open chat is written to
 * `sessionStorage` on every change and selected again as soon as the chat state is up,
 * on a page that shows a chat behind it (not on home, which is always a new chat, nor
 * on the chat page, which selects its own `?id=`). It is selected at once, not after
 * the dialog list (CU-17tkuw6dfxm): the list holds only its first page, and until then
 * the column drew Start Work. The chat's own record settles it, never the list or its
 * messages (CU-17tkuw6ft74): one that does not exist any more or is archived is let go
 * and forgotten, without the "not available" toast (`quietNotFoundId`); one the user
 * leaves for another first is the user's.
 * Until the record has answered, the composer takes no message (`restorePendingId`, at most `RESTORE_LOCK_MAX_MS`):
 * one sent into a chat that turns out to be gone went with it, without a word (CU-17tkuw6ft7b). The record's own
 * "missing" mark settles it, without waiting for its messages' read to give up (it retries for seconds).
 * Restored once per mount; the sheet itself stays closed.
 */
export function useChatBehindPage({
  route,
  state,
  dialogNotFound,
}: {
  route: ComposerRoute;
  state: UnifiedChatState;
  /** The open chat's record answered that it does not exist for this viewer (`MingoUnifiedChat`). */
  dialogNotFound: boolean;
}): void {
  const { activeDialogId, activeDialog, selectDialog } = state;
  // The open chat's record answered that it does not exist (`dialogNotFound` waits for its messages' read to fail too).
  const recordMissing = useMingoDialogRowsStore(s => activeDialogId !== null && s.missing.has(activeDialogId));
  const passedRef = useRef(false);
  // The chat brought back whose own answer is still awaited.
  const pendingRef = useRef<string | null>(null);
  // The restored chat has been the open one (its selection landed).
  const shownRef = useRef(false);
  // When the restored chat was selected: its record has `RESTORE_LOCK_MAX_MS` from then to answer.
  const startedAtRef = useRef(0);

  useEffect(() => {
    if (passedRef.current) return;
    passedRef.current = true;
    const id = readChatBehindPage();
    if (id !== null && activeDialogId === null && isSheetRoute(route)) {
      pendingRef.current = id;
      const store = useManhattanCentreStore.getState();
      store.setQuietNotFoundId(id);
      // Brought back, not opened: the Manhattan v2 centre keeps a closed chat column closed (CU-17tkuw66xzn).
      store.setRestoredDialogId(id);
      // Not known to exist yet: the composer waits for its record (CU-17tkuw6ft7b), in every layout.
      store.setRestorePendingId(id);
      startedAtRef.current = Date.now();
      selectDialog(id);
      return;
    }
    endRestore({ quiet: true });
    // Nothing to bring back: what is open now is what the tab keeps.
    writeChatBehindPage(activeDialogId ?? null);
  }, [activeDialogId, route, selectDialog]);

  // The restored chat's own answer. Runs past the selection above (`activeDialogId` is the restored id by then).
  useEffect(() => {
    const id = pendingRef.current;
    if (id === null) return undefined;
    // Not selected yet: the selection above lands on the next render.
    if (activeDialogId === null && !shownRef.current) return undefined;
    shownRef.current = true;
    if (activeDialogId !== id) {
      // The user picked another chat, or started a new one, first: theirs stands.
      pendingRef.current = null;
      endRestore({ quiet: true });
      return undefined;
    }
    const record = activeDialog?.id === id ? activeDialog : null;
    if (dialogNotFound || recordMissing || record?.archived) {
      pendingRef.current = null;
      endRestore({ quiet: !dialogNotFound });
      selectDialog(null);
      return undefined;
    }
    if (record !== null) {
      // Its record says it is there (a failure of its messages is then the runner's to toast, once the mark goes): the
      // chat is the column's, as it would be after a pick.
      pendingRef.current = null;
      endRestore({ quiet: true });
      return undefined;
    }
    // Its record has not answered: its messages and the list do not say whether it was deleted or archived (the list
    // holds its first page only), so the restore waits for it, `RESTORE_LOCK_MAX_MS` at most. Past that the chat stays,
    // and a "not found" later is toasted as for any chat (the quiet mark goes).
    const timer = window.setTimeout(
      () => {
        if (pendingRef.current !== id) return;
        pendingRef.current = null;
        endRestore({ quiet: true });
      },
      Math.max(0, startedAtRef.current + RESTORE_LOCK_MAX_MS - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [activeDialogId, activeDialog, dialogNotFound, recordMissing, selectDialog]);

  // Written only past the restore pass, so the empty selection of a fresh load does not erase the chat before it has
  // been selected again; a restored chat let go above is forgotten here (its selection goes to `null`).
  useEffect(() => {
    if (passedRef.current && pendingRef.current === null) writeChatBehindPage(activeDialogId ?? null);
  }, [activeDialogId]);
}
