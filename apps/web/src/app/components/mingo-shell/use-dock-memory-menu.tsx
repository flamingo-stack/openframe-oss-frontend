'use client';

import { BrainIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { resolveManageMemoryHref } from '@/app/(app)/mingo/memory/api/memory-chat-api';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';

export function useDockMemoryMenu(
  dialogId: string | null,
  navigate: (href: string) => void,
  extraItems: ActionsMenuItem[],
) {
  const memoryEnabled = useFeatureFlagGate('ai-mingo-conversation-memory-management') === 'on';
  const memoryItems: ActionsMenuItem[] = memoryEnabled
    ? [
        {
          id: 'manage-memory',
          label: 'Manage Memory',
          icon: <BrainIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: () => {
            void resolveManageMemoryHref(dialogId).then(navigate);
          },
        },
      ]
    : [];
  const chatMenuExtraItems = dialogId ? extraItems : [...memoryItems, ...extraItems];
  return {
    memoryEnabled,
    chatMenuItems: dialogId && memoryItems.length > 0 ? memoryItems : undefined,
    chatMenuExtraItems: chatMenuExtraItems.length > 0 ? chatMenuExtraItems : undefined,
  };
}
