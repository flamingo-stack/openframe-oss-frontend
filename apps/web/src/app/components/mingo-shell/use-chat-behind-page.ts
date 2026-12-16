'use client';

import type { UnifiedChatState } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useRef } from 'react';
import { useManhattanCentreStore } from '@/app/components/manhattan-shell/manhattan-centre-store';
import { readChatBehindPage, writeChatBehindPage } from '@/lib/navigation-sidebar-state';
import { type ComposerRoute, isSheetRoute } from './mingo-dock-route';

/**
 * How long a restored chat waits for its record to say whether it still exists and is not archived, once its messages
 * are in or failed: the record is a read of its own (retried), so "gone" or "archived" can come after them.
 */
const RESTORE_ANSWER_GRACE_MS = 3000;

/** Ends the restore: the column and the dock stop drawing a chat on its way (`restoringDialogId`). */
function endRestore({ quiet }: { quiet: boolean }): void {
  const store = useManhattanCentreStore.getState();
  if (store.restoringDialogId !== null) store.setRestoringDialogId(null);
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
  const { activeDialogId, activeDialog, isDialogsLoading, isMessagesLoading, dialogError, dialogsError, selectDialog } =
    state;
  const passedRef = useRef(false);
  // The chat brought back whose own answer is still awaited.
  const pendingRef = useRef<string | null>(null);
  // The restored chat has been the open one (its selection landed).
  const shownRef = useRef(false);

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
    if (dialogNotFound || record?.archived) {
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
    const loaded = !isDialogsLoading && (!isMessagesLoading || dialogsError);
    if (dialogError || loaded) {
      // Its messages failed, or they and the list are in, before its record answered (they are read apart): only the
      // record says whether the chat was deleted (let go, without a toast) or archived (let go, CU-17tkuw6ft74); the
      // list holds its first page only. Waited for, a moment at most; then the chat stays.
      const timer = window.setTimeout(() => {
        if (pendingRef.current !== id) return;
        pendingRef.current = null;
        endRestore({ quiet: true });
      }, RESTORE_ANSWER_GRACE_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    activeDialogId,
    activeDialog,
    dialogNotFound,
    dialogError,
    dialogsError,
    isDialogsLoading,
    isMessagesLoading,
    selectDialog,
  ]);

  // Written only past the restore pass, so the empty selection of a fresh load does not erase the chat before it has
  // been selected again; a restored chat let go above is forgotten here (its selection goes to `null`).
  useEffect(() => {
    if (passedRef.current && pendingRef.current === null) writeChatBehindPage(activeDialogId ?? null);
  }, [activeDialogId]);
}
