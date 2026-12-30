import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRule, filterInput, promoteMemoryNote, updateMemoryEntry } from './memory-api';

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: mocks.post } }));

const version = { entryId: 'memory-fact', expectedRevisionId: 'revision' };
const content = {
  text: 'Updated handoff wording.',
  scope: { kind: 'CUSTOMER' as const, organizationIds: ['customer'] },
  targets: [{ type: 'DEVICE', id: 'device-A' }],
};

describe('Memory write targets', () => {
  beforeEach(() => {
    mocks.post.mockReset();
    const payload = { entry: null, deletedEntryId: null, userErrors: [] };
    mocks.post.mockResolvedValue({
      ok: true,
      data: {
        data: {
          createMingoMemoryRule: payload,
          updateMingoMemoryEntry: payload,
          promoteMingoMemoryNote: payload,
        },
      },
    });
  });

  it.each([updateMemoryEntry, promoteMemoryNote])('preserves stored targets on a wording change', async write => {
    await write(version, content);
    expect(mocks.post.mock.lastCall?.[1].variables.input).toEqual({ ...version, content });
  });

  it('sends the new kind with the same revision, wording, scope, and targets', async () => {
    await updateMemoryEntry(version, { ...content, kind: 'NOTE' });
    expect(mocks.post.mock.lastCall?.[1].variables.input).toEqual({ ...version, content, kind: 'NOTE' });
  });

  it('allows a new Rule intended to apply to the whole customer', async () => {
    const newRule = { ...content, targets: [] };
    await createMemoryRule(newRule, 'request-id');
    expect(mocks.post.mock.lastCall?.[1].variables.input).toEqual({ requestId: 'request-id', content: newRule });
  });

  it('passes candidate filters to the server', () => {
    expect(filterInput({ kinds: ['NOTE'], statuses: ['ACTIVE'], isCandidate: true })).toEqual({
      kinds: ['NOTE'],
      statuses: ['ACTIVE'],
      isCandidate: true,
    });
  });
});
