import { expect, it, vi } from 'vitest';
import { createMingoHistoryReader } from './mingo-history-reader';

const flags = vi.hoisted(() => ({ memoryEnabled: vi.fn() }));

vi.mock('@/lib/feature-flags', () => ({
  featureFlags: {
    mingoChatAttachments: { enabled: () => false },
    mingoMemory: { enabled: flags.memoryEnabled },
  },
}));

it('includes the Memory history fields only while the flag is enabled', async () => {
  const post = vi.fn().mockResolvedValue({
    messages: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
  });
  const readHistory = createMingoHistoryReader(post, 'ADMIN_AI_CHAT');

  flags.memoryEnabled.mockReturnValue(false);
  await readHistory({ dialogId: 'dialog-1' });
  const disabledQuery = post.mock.lastCall?.[0];
  expect(disabledQuery).not.toContain('appliedMingoRules');
  expect(disabledQuery).not.toContain('allowedApprovalRuleScopes');
  expect(disabledQuery).not.toContain('ruleScope');

  flags.memoryEnabled.mockReturnValue(true);
  await readHistory({ dialogId: 'dialog-1' });
  const enabledQuery = post.mock.lastCall?.[0];
  expect(enabledQuery).toContain('appliedMingoRules');
  expect(enabledQuery).toContain('allowedApprovalRuleScopes');
  expect(enabledQuery).toContain('ruleScope');
});
