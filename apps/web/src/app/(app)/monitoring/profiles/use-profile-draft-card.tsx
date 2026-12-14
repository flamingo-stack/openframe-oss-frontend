'use client';

import type { ReactNode } from 'react';
import type { MingoUnifiedChat } from '@/app/(app)/mingo/hooks/use-mingo-unified-chat-state';
import { MingoProfileCard } from './profile-mingo-card';
import { latestMingoProfileResult } from './profile-mingo-draft';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

const SAVE_DRAFT_REQUEST = 'Save this configuration profile draft. Show me the approval before applying it.';

/**
 * The card over the composer for the profile Mingo last drafted or saved in the open chat, or null when there is
 * none. `shown`: the chat's thread is on screen (its page, or the sheet over a page). The card is drawn while the
 * flag is still read: the result is the chat's own, and a chat holds one only where the flag was on, so holding it
 * back would only move the composer when the answer lands.
 */
export function useProfileDraftCard(chat: MingoUnifiedChat, shown: boolean): ReactNode {
  const gate = useWindowsMdmProfilesGate();
  const result = shown && gate !== 'off' ? latestMingoProfileResult(chat.state.messages) : null;
  if (!result) return null;

  const dialog = chat.state.activeDialog;
  const status = dialog && chat.dialogStatusOf(dialog);
  const canRequestSave =
    chat.state.activeDialogId != null &&
    !dialog?.archived &&
    !chat.state.isLoading &&
    status !== 'working' &&
    status !== 'approval';

  return (
    <MingoProfileCard
      result={result}
      onRequestSave={canRequestSave ? () => chat.state.sendMessage(SAVE_DRAFT_REQUEST) : undefined}
    />
  );
}
