import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { fetchMemoryHistory } from './memory-api';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post } }));

const entryId = 'c84b8e4a-91e7-45f1-b68c-51f627842ab5';
const globalId = toGlobalId('MingoMemoryEntry', entryId);
const revision = { id: 'revision-1', text: 'Patch on Sunday.' };
const pageInfo = { hasNextPage: true, hasPreviousPage: false, startCursor: 'first', endCursor: 'next' };

describe('Memory history query', () => {
  beforeEach(() => {
    post.mockReset();
  });

  it.each([entryId, globalId])('loads the authorized history for %s', async id => {
    post.mockImplementation(async (_url, { variables }) => ({
      ok: true,
      data: {
        data: { node: variables.id === globalId ? { history: { edges: [{ node: revision }], pageInfo } } : null },
      },
    }));
    const signal = new AbortController().signal;

    await expect(fetchMemoryHistory(id, 'previous', signal)).resolves.toEqual({ revisions: [revision], pageInfo });
    expect(post).toHaveBeenCalledExactlyOnceWith(
      '/chat/graphql',
      { query: expect.stringContaining('node(id: $id)'), variables: { id: globalId, first: 20, after: 'previous' } },
      { signal },
    );
  });

  it('keeps an unavailable entry indistinguishable from a deleted entry', async () => {
    post.mockResolvedValue({ ok: true, data: { data: { node: null } } });

    await expect(fetchMemoryHistory(entryId, null)).resolves.toBeNull();
  });
});
