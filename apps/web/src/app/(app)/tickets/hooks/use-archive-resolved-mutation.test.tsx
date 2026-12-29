/**
 * "Archive Resolved" sends the filter the Resolved lane is read by (its dialog states that lane's number): a filter
 * dropped on the way archives more than was said.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { ARCHIVE_RESOLVED_TICKETS_MUTATION } from '../queries/ticket-queries';
import { ticketService } from '../services';
import { type ArchiveResolvedFilter, useArchiveResolvedMutation } from './use-archive-resolved-mutation';

const spies = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast: vi.fn() }),
}));

/** The last request's body as the backend reads it. */
const sent = () => JSON.parse(JSON.stringify(spies.post.mock.calls.at(-1)?.[1]));

async function archive(filter: ArchiveResolvedFilter) {
  let run: ReturnType<typeof useArchiveResolvedMutation> | undefined;
  function Harness() {
    run = useArchiveResolvedMutation();
    return null;
  }
  act(
    () =>
      void mount(
        <QueryClientProvider client={new QueryClient()}>
          <Harness />
        </QueryClientProvider>,
      ),
  );
  await act(async () => void (await run?.mutateAsync(filter)));
  return sent();
}

beforeEach(() => {
  spies.post.mockReset();
  spies.post.mockResolvedValue({ ok: true, data: { data: { archiveResolvedTickets: { count: 1, userErrors: [] } } } });
});
afterEach(unmountAll);

const EVERY_FILTER: Required<ArchiveResolvedFilter> = {
  organizationIds: ['org-1'],
  assigneeIds: ['u-me', 'unassigned'],
  tagIds: ['tag-1'],
  unreadOnly: true,
  activity: ['STALE'],
};

it.each<[string, ArchiveResolvedFilter, object]>([
  ['no filter', {}, {}],
  ['empty filters', { organizationIds: [], assigneeIds: [], tagIds: [], unreadOnly: false, activity: [] }, {}],
  ['a person', { assigneeIds: ['u-me'] }, { assigneeIds: ['u-me'] }],
  ['nobody', { assigneeIds: ['unassigned'] }, { unassigned: true }],
  [
    'every filter',
    EVERY_FILTER,
    {
      organizationIds: ['org-1'],
      assigneeIds: ['u-me'],
      unassigned: true,
      tagIds: ['tag-1'],
      hasUnreadNotifications: true,
      activity: ['STALE'],
    },
  ],
])('archives by %s exactly as the lane is read', async (_name, filter, expected) => {
  expect(await archive(filter)).toEqual({ query: ARCHIVE_RESOLVED_TICKETS_MUTATION, variables: { filter: expected } });

  await ticketService.fetchBoardColumnByStatusId({ ...filter, statusId: 'resolved', limit: 20 });
  expect(sent().variables.filter).toEqual({ ...expected, statusIds: ['resolved'] });
});
