import { expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { createMingoHistoryReader } from './mingo-history-reader';

const flags = vi.hoisted(() => ({ memoryEnabled: vi.fn(), playbooksEnabled: vi.fn() }));

vi.mock('@/lib/feature-flags', () => ({
  featureFlags: {
    mingoChatAttachments: { enabled: () => false },
    mingoMemory: { enabled: flags.memoryEnabled },
    mingoPlaybooks: { enabled: flags.playbooksEnabled },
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
  expect(disabledQuery).not.toContain('appliedMingoSessionNotes');
  expect(disabledQuery).not.toContain('allowedApprovalRuleScopes');
  expect(disabledQuery).not.toContain('ruleScope');

  flags.memoryEnabled.mockReturnValue(true);
  await readHistory({ dialogId: 'dialog-1' });
  const enabledQuery = post.mock.lastCall?.[0];
  expect(enabledQuery).toContain('appliedMingoRules');
  expect(enabledQuery).toContain('appliedMingoSessionNotes');
  expect(enabledQuery).toContain('allowedApprovalRuleScopes');
  expect(enabledQuery).toContain('ruleScope');
});

it('asks which playbook a message started only while playbooks are on', async () => {
  const post = vi.fn().mockResolvedValue({ messages: null });
  const readHistory = createMingoHistoryReader(post, 'ADMIN_AI_CHAT');

  flags.playbooksEnabled.mockReturnValue(false);
  await readHistory({ dialogId: 'dialog-1' });
  expect(post.mock.lastCall?.[0]).not.toContain('playbookCommand');

  flags.playbooksEnabled.mockReturnValue(true);
  await readHistory({ dialogId: 'dialog-1' });
  expect(post.mock.lastCall?.[0]).toContain('playbookCommand');
});

it.each(['message-1', toGlobalId('Message', 'message-1')])(
  'uses the raw Message ID in history for either transport format (%s)',
  async id => {
    const entryId = toGlobalId('MingoMemoryEntry', 'entry-1');
    const nextCursor = toGlobalId('Message', 'earlier-message');
    const post = vi.fn().mockResolvedValue({
      messages: {
        edges: [{ node: { id, appliedMingoSessionNotes: [{ entry: { id: entryId } }] } }],
        pageInfo: { hasNextPage: true, endCursor: nextCursor },
      },
    });
    const readHistory = createMingoHistoryReader(post, 'ADMIN_AI_CHAT');

    await expect(readHistory({ dialogId: 'dialog-1' })).resolves.toMatchObject({
      messages: [{ id: 'message-1', appliedMingoSessionNotes: [{ entry: { id: entryId } }] }],
      nextCursor,
    });
  },
);
