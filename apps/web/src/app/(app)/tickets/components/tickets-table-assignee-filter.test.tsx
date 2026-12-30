/**
 * The ASSIGNEE header filter of the tickets table for a person without View on Users and roles (RBAC, CU-17tkuw6b73x),
 * over the real gates: "Me", "Unassigned", and whoever a link filters by as "Hidden", so that they can be unticked.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { FIRST_PAGE_FOOTER, firstPagePager } from '@/app/hooks/cursor-pager.fixtures';
import { asked, mountWithPeople } from '@/app/hooks/people-access.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tickets',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../hooks/use-tickets-query', () => ({
  TICKETS_PAGE_SIZE: 20,
  useTicketsQuery: () => ({
    dialogs: [],
    filteredCount: 0,
    isLoading: false,
    isPending: false,
    error: null,
    refetch: vi.fn(),
    pager: FIRST_PAGE_FOOTER,
  }),
}));
vi.mock('../hooks/use-tickets-actions', () => ({
  emphasizeNewTicketAction: (actions: unknown[]) => actions,
  useTicketsActions: () => ({ actions: [], menuActions: [], dialog: null }),
}));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: [], isLoading: false }),
}));
vi.mock('./ticket-tag-filter', () => ({ TicketTagFilter: () => null }));
vi.mock('./tickets-filter-modal', () => ({ TicketsFilterModal: () => null }));
vi.mock('./tickets-empty-state', () => ({ TicketsEmptyState: () => null }));
const header = vi.hoisted(() => ({ rows: [] as { value: string; label: string }[] | undefined }));
vi.mock('./ticket-table-columns', async importOriginal => ({
  ...(await importOriginal<object>()),
  TicketTableBody: ({ assigneeOptions }: { assigneeOptions?: { value: string; label: string }[] }) => {
    header.rows = assigneeOptions;
    return null;
  },
}));

import { CurrentTickets } from './tickets-table';

const noop = () => {};
// Searched: a list with no filter and no tickets is the first-run screen, with no header.
const list = (assigneeIds: string[]) => (
  <CurrentTickets
    search="printer"
    onSearchChange={noop}
    querySearch="printer"
    pager={firstPagePager(20)}
    tagIds={[]}
    onTagIdsChange={noop}
    sort={{ direction: 'DESC' } as never}
    onSortChange={noop}
    assigneeIds={assigneeIds}
    onFiltersChange={noop}
  />
);
const labels = () => header.rows?.map(({ value, label }) => `${value}: ${label}`);

beforeEach(() => {
  stubLayoutApis();
  person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE');
  answerFeatureFlags({ roles: true });
  header.rows = undefined;
});
afterEach(unmountAll);

it('offers "Me" and "Unassigned" without View on Users and roles', async () => {
  await mountWithPeople(list([]));
  expect(labels()).toEqual(['u-me: Me', 'unassigned: Unassigned']);
  expect(asked).toEqual([]);
});

it.each([[['u-ann', 'u-me']], [['unassigned', 'u-ann', 'u-me']]])(
  'lists the people a link filters by too, each row once (%j)',
  async ids => {
    await mountWithPeople(list(ids));
    expect(labels()).toEqual(['u-me: Me', 'unassigned: Unassigned', 'u-ann: Hidden']);
  },
);

it('has no row and asks for nobody while the role is being read', async () => {
  useFeatureFlagsStore.getState().reset();
  await mountWithPeople(list(['u-ann']));
  expect(labels()).toEqual([]);
  expect(asked).toEqual([]);
});

it.each<[string, () => void]>([
  ['with the permission', () => void (person.me = everythingBut())],
  ['with roles off', () => answerFeatureFlags({ roles: false })],
])('lists the people by name %s', async (_state, arrange) => {
  arrange();
  await mountWithPeople(list(['u-ann']));
  expect(labels()).toEqual(['u-me: Sam Doe', 'u-ann: Ann Lee']);
  unmountAll();
  // A link's filter can be read and unticked, and is nobody the people are asked for.
  await mountWithPeople(list(['unassigned']));
  expect(labels()).toEqual(['unassigned: Unassigned', 'u-me: Sam Doe', 'u-ann: Ann Lee']);
  expect(asked).toEqual(['useAssigneeOptionsQuery']);
});
