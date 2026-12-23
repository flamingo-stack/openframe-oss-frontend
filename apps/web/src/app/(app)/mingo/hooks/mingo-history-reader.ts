import type { MingoChatType } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  createMingoGraphqlHistory,
  type MingoGraphqlPost,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { featureFlags } from '@/lib/feature-flags';
import { rawIdOfType } from '@/lib/relay-id';

/** Reads the optional history fields only while their backend feature is enabled. */
export function createMingoHistoryReader(post: MingoGraphqlPost, chatType: MingoChatType) {
  const read = createMingoGraphqlHistory(post, {
    chatType,
    attachments: () => featureFlags.mingoChatAttachments.enabled(),
    playbookCommand: () => featureFlags.mingoPlaybooks.enabled(),
    appliedRules: () => featureFlags.mingoMemory.enabled(),
    appliedSessionNotes: () => featureFlags.mingoMemory.enabled(),
    approvalRuleScopes: () => featureFlags.mingoMemory.enabled(),
  });
  return async (...args: Parameters<typeof read>) => {
    const page = await read(...args);
    if (!page.messages) return page;
    return {
      ...page,
      messages: page.messages.map(row => ({ ...row, id: rawIdOfType('Message', row.id) })),
    };
  };
}
