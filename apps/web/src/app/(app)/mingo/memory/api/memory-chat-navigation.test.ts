import { describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { resolveManageMemoryHref } from './memory-chat-api';

const mocks = vi.hoisted(() => ({ graphql: vi.fn() }));
vi.mock(import('./memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  memoryGraphql: mocks.graphql,
}));

describe('Manage Memory navigation', () => {
  it.each([{ organizationIds: [] }, { organizationIds: ['org-a', 'org-b'] }])(
    'opens the general page for $organizationIds',
    async ({ organizationIds }) => {
      mocks.graphql.mockResolvedValueOnce({
        dialog: { mingoMemoryContext: { organizations: organizationIds.map(id => ({ id })) } },
      });
      await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(routes.mingo.memory());
    },
  );

  it('opens that Customer’s Memory for one accessible Customer', async () => {
    const organizationId = 'org-a';
    mocks.graphql.mockResolvedValueOnce({
      dialog: { mingoMemoryContext: { organizations: [{ id: organizationId }] } },
    });
    await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(
      routes.customers.details(organizationId, { tab: 'memory' }),
    );
  });

  it('falls back to the general page if the chat context cannot be loaded', async () => {
    mocks.graphql.mockRejectedValueOnce(new Error('Chat context unavailable'));
    await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(routes.mingo.memory());
  });

  it('treats a raw ID and its encoded ID as one customer', async () => {
    const id = 'org-a';
    mocks.graphql.mockResolvedValueOnce({
      dialog: { mingoMemoryContext: { organizations: [{ id }, { id: toGlobalId('Organization', id) }] } },
    });
    await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(routes.customers.details(id, { tab: 'memory' }));
  });
});
