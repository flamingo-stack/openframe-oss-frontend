import type { MingoChatType } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  createMingoGraphqlHistory,
  type MingoGraphqlPost,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { featureFlags } from '@/lib/feature-flags';
import { rawIdOfType } from '@/lib/relay-id';

/** Reads the optional history fields only while their backend feature is enabled. */
export function createMingoHistoryReader(post: MingoGraphqlPost, chatType: MingoChatType) {
  const options = {
    chatType,
    attachments: () => featureFlags.mingoChatAttachments.enabled(),
    playbookCommand: () => featureFlags.mingoPlaybooks.enabled(),
    askListedOnly: () => featureFlags.mingoPlaybooks.enabled(),
    appliedRules: () => featureFlags.mingoMemory.enabled(),
    approvalRuleScopes: () => featureFlags.mingoMemory.enabled(),
  };
  const read = createMingoGraphqlHistory(post, { ...options, appliedSessionNotes: options.appliedRules });
  const readWithoutSessionNotes = createMingoGraphqlHistory(post, options);
  return async (params: Parameters<typeof read>[0]) => {
    const page = await read(params).catch((error: unknown) => {
      const refused = error instanceof Error && 'refused' in error && error.refused === true;
      const missingSessionNotes = refused && error.message.includes('appliedMingoSessionNotes');
      if (!missingSessionNotes) throw error;
      return readWithoutSessionNotes(params);
    });
    if (!page.messages) return page;
    return {
      ...page,
      messages: page.messages.map(row => ({ ...row, id: rawIdOfType('Message', row.id) })),
    };
  };
}
