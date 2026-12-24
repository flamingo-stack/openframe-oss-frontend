'use client';

import { usePinnedCommands } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useChatRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import { startChip } from '../stores/mingo-launcher-store';

/**
 * What the hub pins beside Mingo's chats ("What to ask?"), as every screen of this app offers it: which ones, and what
 * each is called, is the hub's to say. `loading`: not known yet, so a screen laid out around them holds their place.
 */
export function useMingoPinnedCommands() {
  const pinned = usePinnedCommands(useChatRuntime()?.endpoints.commandsUrl);
  return { ...pinned, onStart: startChip };
}
