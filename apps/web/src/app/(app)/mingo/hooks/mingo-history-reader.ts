import type { MingoChatType } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  createMingoGraphqlHistory,
  type MingoGraphqlPost,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { featureFlags } from '@/lib/feature-flags';
import { rawIdOfType } from '@/lib/relay-id';

/** The fields an environment's backend may not have yet, though their feature is on. */
interface NewestFields {
  sessionNotes: boolean;
  askListedOnly: boolean;
}

/** Reads the optional history fields only while their backend feature is enabled. */
export function createMingoHistoryReader(post: MingoGraphqlPost, chatType: MingoChatType) {
  const options = {
    chatType,
    attachments: () => featureFlags.mingoChatAttachments.enabled(),
    playbookCommand: () => featureFlags.mingoPlaybooks.enabled(),
    appliedRules: () => featureFlags.mingoMemory.enabled(),
    approvalRuleScopes: () => featureFlags.mingoMemory.enabled(),
  };
  type Read = ReturnType<typeof createMingoGraphqlHistory>;
  type Params = Parameters<Read>[0];
  /** One page, asked again without a field the environment's backend does not have yet. */
  const readPage = async (params: Params, { sessionNotes, askListedOnly }: NewestFields): ReturnType<Read> => {
    const read = createMingoGraphqlHistory(post, {
      ...options,
      appliedSessionNotes: sessionNotes && options.appliedRules,
      askListedOnly: askListedOnly && options.playbookCommand,
    });
    try {
      return await read(params);
    } catch (error) {
      const refused = error instanceof Error && 'refused' in error && error.refused === true ? error.message : '';
      if (sessionNotes && refused.includes('appliedMingoSessionNotes')) {
        return readPage(params, { sessionNotes: false, askListedOnly });
      }
      if (askListedOnly && refused.includes('listedOnly'))
        return readPage(params, { sessionNotes, askListedOnly: false });
      throw error;
    }
  };
  return async (params: Params) => {
    const page = await readPage(params, { sessionNotes: true, askListedOnly: true });
    if (!page.messages) return page;
    return {
      ...page,
      messages: page.messages.map(row => ({ ...row, id: rawIdOfType('Message', row.id) })),
    };
  };
}
