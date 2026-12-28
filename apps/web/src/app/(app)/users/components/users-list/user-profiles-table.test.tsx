/**
 * The profiles list that could not be read (Figma "IAM" 11.3): the message and Try Again in the table's place, and the
 * button reads the list again.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';
import { firstPageProps } from '@/app/hooks/cursor-pager.fixtures';

const server = vi.hoisted(() => ({ fails: true }));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useLazyLoadQuery: () => {
    if (server.fails) throw new Error('the list is down');
    return {
      profiles: { totalCount: 0, edges: [], pageInfo: {} },
      profileFilters: { customers: [], statuses: [], licenses: [], deprovisioned: 0, leftOut: 0 },
    };
  },
  useMutation: () => [() => {}, false],
  useRelayEnvironment: () => ({}),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/hooks/use-paged-table', async () => {
  const fixtures = await import('@/app/hooks/cursor-pager.fixtures');
  return {
    usePagedTable: () => ({ pager: fixtures.FIRST_PAGE_FOOTER, refresh: undefined }),
    useLoadingPagedTable: () => ({ pager: null, refresh: undefined }),
  };
});

import { ProfilesTable } from './user-profiles-table';
import { USERS_PAGE_SIZE } from './users-columns';

stubTableBrowserApis();

function mountTable() {
  return mount(
    <ProfilesTable
      position={firstPageProps(USERS_PAGE_SIZE)}
      query={null}
      debouncedSearch=""
      selections={{ customer: [], status: [], license: [] }}
      onSelectionsChange={() => {}}
      isPending={false}
      filtersWindow={{ open: false, onClose: () => {} }}
    />,
  ).container;
}

beforeEach(() => {
  server.fails = true;
  // React reports the caught error to the console.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  unmountAll();
  vi.restoreAllMocks();
});

describe('the Users list that could not be read', () => {
  it('says so, and Try Again reads it again', async () => {
    const container = mountTable();
    expect(container.textContent).toContain("Couldn't load users.");
    expect(container.textContent).toContain('Try again in a moment.');
    const retry = [...container.querySelectorAll('button')].find(button => button.textContent === 'Try Again');

    server.fails = false;
    await act(async () => retry?.click());
    expect(container.textContent).toContain('No users yet');
    expect(container.textContent).not.toContain("Couldn't load users.");
  });
});
