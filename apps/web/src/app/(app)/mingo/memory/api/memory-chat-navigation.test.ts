import { describe, expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';
import { resolveManageMemoryHref } from './memory-chat-api';

const mocks = vi.hoisted(() => ({ graphql: vi.fn() }));
vi.mock('./memory-api', () => ({ memoryGraphql: mocks.graphql }));

describe('Manage Memory navigation', () => {
  it.each([{ organizationIds: [] }, { organizationIds: ['org-a', 'org-b'] }])(
    'opens the general page for $organizationIds',
    async ({ organizationIds }) => {
      mocks.graphql.mockResolvedValueOnce({ dialog: { mingoMemoryContext: { organizationIds } } });
      await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(routes.mingo.memory());
    },
  );

  it('opens that Customer’s Memory for one accessible Customer', async () => {
    const organizationId = 'org-a';
    mocks.graphql.mockResolvedValueOnce({ dialog: { mingoMemoryContext: { organizationIds: [organizationId] } } });
    await expect(resolveManageMemoryHref('dialog-1')).resolves.toBe(
      routes.customers.details(organizationId, { tab: 'memory' }),
    );
  });
});
