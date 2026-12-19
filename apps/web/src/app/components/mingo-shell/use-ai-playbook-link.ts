'use client';

import { useEffect } from 'react';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { onDesktopPlaybookLink, takeDesktopPlaybookCommand } from '@/lib/native-shell';
import { isDesktopShell } from '@/lib/platform';

async function draftPendingCommand(): Promise<void> {
  const command = await takeDesktopPlaybookCommand();
  if (command) useMingoLauncherStore.getState().draftToMingo({ text: command });
}

/** One subscription per document: the shell's listeners are never removed, so a remounted dock must not add another. */
let listening = false;

/**
 * Opens Mingo for a playbook link (`openframe-console://ai/playbook?name=/opensec …`): its command is written in a
 * new chat's message box and never sent. Called by the composer dock, so a link that came before sign-in stays with
 * the desktop shell until Mingo can be written to.
 */
export function useAiPlaybookLink(): void {
  useEffect(() => {
    if (!isDesktopShell()) return;
    void (async () => {
      if (!listening) {
        listening = true;
        try {
          await onDesktopPlaybookLink(() => {
            // With no dock (signed out, a locked workspace) the command stays with the shell for the next one.
            if (useMingoLauncherStore.getState().dockMounted) void draftPendingCommand();
          });
        } catch (error) {
          listening = false;
          console.error('[Native Shell] Mingo link listener failed:', error);
        }
      }
      // After the listener, so a link that lands in between is taken by one of the two.
      await draftPendingCommand();
    })();
  }, []);
}
