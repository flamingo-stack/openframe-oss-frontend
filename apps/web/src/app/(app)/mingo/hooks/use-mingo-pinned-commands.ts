'use client';

import { sentByChip } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { type PinnedCommand, usePinnedCommands } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useChatRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import { useMingoLauncherStore } from '../stores/mingo-launcher-store';

/** Starts a pinned command as a tap on any chip starts its own: its words in a new chat, the playbook beside them. */
function startPinned(command: PinnedCommand): void {
  const { text, playbook } = sentByChip(command);
  useMingoLauncherStore.getState().sendToMingo(text, playbook);
}

/**
 * What the hub pins beside Mingo's chats ("What to ask?"), as every screen of this app offers it: which ones, and what
 * each is called, is the hub's to say. `loading`: not known yet, so a screen laid out around them holds their place.
 */
export function useMingoPinnedCommands() {
  const pinned = usePinnedCommands(useChatRuntime()?.endpoints.commandsUrl);
  return { ...pinned, onStart: startPinned };
}
