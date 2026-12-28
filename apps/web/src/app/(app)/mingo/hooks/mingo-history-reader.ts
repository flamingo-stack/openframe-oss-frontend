import type { MingoChatType } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  createMingoGraphqlHistory,
  type MingoGraphqlPost,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { featureFlags } from '@/lib/feature-flags';

/** Reads the optional history fields only while their backend feature is enabled. */
export function createMingoHistoryReader(post: MingoGraphqlPost, chatType: MingoChatType) {
  return createMingoGraphqlHistory(post, {
    chatType,
    attachments: () => featureFlags.mingoChatAttachments.enabled(),
    playbookCommand: () => featureFlags.mingoPlaybooks.enabled(),
    appliedRules: () => featureFlags.mingoMemory.enabled(),
    approvalRuleScopes: () => featureFlags.mingoMemory.enabled(),
  });
}
