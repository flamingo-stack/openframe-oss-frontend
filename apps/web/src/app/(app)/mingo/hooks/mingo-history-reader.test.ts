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
  expect(post.mock.lastCall?.[0]).not.toContain('listedOnly');

  flags.playbooksEnabled.mockReturnValue(true);
  await readHistory({ dialogId: 'dialog-1' });
  expect(post.mock.lastCall?.[0]).toContain('playbookCommand');
  expect(post.mock.lastCall?.[0]).toContain('listedOnly');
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

it('recovers history with Rules on a Memory tenant predating applied session notes', async () => {
  const unknown = Object.assign(new Error("Cannot query field 'appliedMingoSessionNotes' on type 'Message'."), {
    refused: true,
  });
  flags.memoryEnabled.mockReturnValue(true);
  const post = vi.fn().mockImplementation(async (query: string) => {
    if (query.includes('appliedMingoSessionNotes')) throw unknown;
    return {
      messages: { edges: [{ node: { id: 'old-message', appliedMingoRules: [] } }], pageInfo: { hasNextPage: false } },
    };
  });
  const reader = createMingoHistoryReader(post, 'ADMIN_AI_CHAT');
  await expect(reader({ dialogId: 'dialog-1' })).resolves.toMatchObject({ messages: [{ id: 'old-message' }] });
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.lastCall?.[0]).toContain('appliedMingoRules');
  expect(post.mock.lastCall?.[1]).toEqual(post.mock.calls[0]?.[1]);
});

it('reads history from a backend with neither of the newest fields', async () => {
  const refuse = (message: string) => Object.assign(new Error(message), { refused: true });
  flags.memoryEnabled.mockReturnValue(true);
  flags.playbooksEnabled.mockReturnValue(true);
  const post = vi.fn().mockImplementation(async (query: string) => {
    if (query.includes('listedOnly')) throw refuse("Cannot query field 'listedOnly' on type 'AskData'.");
    if (query.includes('appliedMingoSessionNotes')) throw refuse("Cannot query field 'appliedMingoSessionNotes'.");
    return { messages: { edges: [{ node: { id: 'old-message' } }], pageInfo: { hasNextPage: false } } };
  });
  const reader = createMingoHistoryReader(post, 'ADMIN_AI_CHAT');
  await expect(reader({ dialogId: 'dialog-1' })).resolves.toMatchObject({ messages: [{ id: 'old-message' }] });
  expect(post).toHaveBeenCalledTimes(3);
  expect(post.mock.lastCall?.[0]).toContain('playbookCommand');
});

it.each([
  Object.assign(new Error('Not authorized'), { refused: true }),
  new Error('appliedMingoSessionNotes temporarily unavailable'),
])('does not drop session notes and retry an unrelated failure (%s)', async failure => {
  flags.memoryEnabled.mockReturnValue(true);
  const post = vi.fn().mockRejectedValue(failure);
  await expect(createMingoHistoryReader(post, 'ADMIN_AI_CHAT')({ dialogId: 'dialog-1' })).rejects.toBe(failure);
  expect(post).toHaveBeenCalledOnce();
});
