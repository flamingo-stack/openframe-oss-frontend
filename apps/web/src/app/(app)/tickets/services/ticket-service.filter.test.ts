/**
 * The ticket list is scoped on the server: every axis a tab narrows on has to reach
 * `TicketFilterInput` as sent, and an empty axis must not be sent at all (the backend
 * reads an empty list as "no filter", but an absent key is what the schema contract is).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GET_BOARD_COLUMN_TICKETS_QUERY,
  GET_TICKETS_PAGE_QUERY,
  GET_TICKETS_PAGE_WITH_TYPE_QUERY,
  GET_TICKETS_QUERY,
} from '../queries/ticket-queries';
import { UNASSIGNED } from '../utils/ticket-filter-input';
import { ticketService } from './index';

const spies = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));

const EMPTY_PAGE = {
  ok: true,
  data: {
    data: {
      tickets: {
        edges: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        filteredCount: 0,
      },
    },
  },
};

function sentFilter(): Record<string, unknown> {
  const body = spies.post.mock.calls.at(-1)?.[1] as { variables: { filter: Record<string, unknown> } };
  return body.variables.filter;
}

describe('ticketService.fetchDialogs filter', () => {
  beforeEach(() => {
    spies.post.mockReset();
    spies.post.mockResolvedValue(EMPTY_PAGE);
  });

  it('sends deviceIds as the device axis of TicketFilterInput', async () => {
    await ticketService.fetchDialogs({ statusIds: ['st-1'], deviceIds: ['machine-1'], limit: 20 });

    expect(sentFilter()).toEqual({ statusIds: ['st-1'], deviceIds: ['machine-1'] });
  });

  it('sends organizationIds as the customer axis of TicketFilterInput', async () => {
    await ticketService.fetchDialogs({ statusIds: ['st-1'], organizationIds: ['org-1'], limit: 20 });

    expect(sentFilter()).toEqual({ statusIds: ['st-1'], organizationIds: ['org-1'] });
  });

  it("sends requesterIds as the person axis of TicketFilterInput (a user page's Tickets tab)", async () => {
    await ticketService.fetchDialogs({ statusIds: ['st-1'], requesterIds: ['person-1'], limit: 20 });

    expect(sentFilter()).toEqual({ statusIds: ['st-1'], requesterIds: ['person-1'] });
  });

  it('leaves an empty axis out instead of sending an empty list', async () => {
    await ticketService.fetchDialogs({
      statusIds: ['st-1'],
      deviceIds: [],
      organizationIds: [],
      requesterIds: [],
      limit: 20,
    });

    expect(sentFilter()).toEqual({ statusIds: ['st-1'] });
  });

  it('reports the server-side match count, not the page length', async () => {
    spies.post.mockResolvedValue({
      ...EMPTY_PAGE,
      data: { data: { tickets: { ...EMPTY_PAGE.data.data.tickets, filteredCount: 57 } } },
    });

    const page = await ticketService.fetchDialogs({ statusIds: ['st-1'], deviceIds: ['machine-1'], limit: 20 });

    expect(page.filteredCount).toBe(57);
    expect(page.dialogs).toEqual([]);
  });
});

/**
 * The document a ticket page is read with before ticket types (CU-17tkuw6fcge), as it was written: the default
 * document must stay this text, since a saas-ai-agent without `Ticket.type` refuses a document that selects it.
 */
const fragment = GET_TICKETS_QUERY.slice(GET_TICKETS_QUERY.indexOf('\n  fragment TicketListRow'), -1);
const PAGE_QUERY_BEFORE_TYPES = `
  query GetTicketsPage(
    $filter: TicketFilterInput
    $first: Int
    $after: String
    $last: Int
    $before: String
    $search: String
    $sort: SortInput!
  ) {
    tickets(filter: $filter, first: $first, after: $after, last: $last, before: $before, search: $search, sort: $sort) {
      edges {
        cursor
        node {
          ...TicketListRow
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
    }
  }
  ${fragment}
`;

const FIRST_PAGE = { first: 20, after: null, last: null, before: null };

function sentBody(): { query: string; variables: Record<string, unknown> } {
  return spies.post.mock.calls.at(-1)?.[1] as { query: string; variables: Record<string, unknown> };
}

describe('ticketService.fetchTicketsPage and ticket types', () => {
  beforeEach(() => {
    spies.post.mockReset();
    spies.post.mockResolvedValue(EMPTY_PAGE);
  });

  it('reads with the document of before ticket types unless asked for the type', async () => {
    expect(fragment.startsWith('\n  fragment TicketListRow on Ticket {')).toBe(true);
    // Sliced from the live fragment, so the equality below cannot see a field added there: the row fragment is shared
    // with every ticket list and picker, and a row-level `type` in it reaches all of them.
    expect(fragment).not.toMatch(/^ {4}type$/m);
    expect(GET_TICKETS_PAGE_QUERY).toBe(PAGE_QUERY_BEFORE_TYPES);

    await ticketService.fetchTicketsPage({ statusIds: ['st-1'], organizationIds: ['org-1'], page: FIRST_PAGE });

    expect(sentBody().query).toBe(PAGE_QUERY_BEFORE_TYPES);
    expect(sentBody().variables.filter).toEqual({ statusIds: ['st-1'], organizationIds: ['org-1'] });
  });

  it('selects each row’s type with `withType`, and keeps the flag out of the variables', async () => {
    await ticketService.fetchTicketsPage({ statusIds: ['st-1'], page: FIRST_PAGE, withType: true });

    const { query, variables } = sentBody();
    expect(query).toBe(GET_TICKETS_PAGE_WITH_TYPE_QUERY);
    expect(query).toContain('...TicketListRow\n          type\n        }');
    // The same document otherwise: the two cannot drift.
    expect(query.replace('\n          type', '')).toBe(PAGE_QUERY_BEFORE_TYPES);
    expect(variables).not.toHaveProperty('withType');
  });

  it('sends the ticked types as `TicketFilterInput.types`, and no key for none', async () => {
    await ticketService.fetchTicketsPage({
      statusIds: ['st-1'],
      types: ['INCIDENT'],
      page: FIRST_PAGE,
      withType: true,
    });
    expect(sentBody().variables.filter).toEqual({ statusIds: ['st-1'], types: ['INCIDENT'] });

    await ticketService.fetchTicketsPage({ statusIds: ['st-1'], types: [], page: FIRST_PAGE, withType: true });
    expect(sentBody().variables.filter).toEqual({ statusIds: ['st-1'] });
  });

  it('maps the row’s type into the dialog', async () => {
    const node = (ticketId: string, type?: string | null) => ({
      id: `g-${ticketId}`,
      ticketId,
      ticketNumber: 1,
      title: 'A ticket',
      owner: { type: 'ADMIN' },
      createdAt: '2026-03-10T09:30:00Z',
      ...(type !== undefined && { type }),
    });
    spies.post.mockResolvedValue({
      ...EMPTY_PAGE,
      data: {
        data: {
          tickets: {
            ...EMPTY_PAGE.data.data.tickets,
            edges: [
              { cursor: 'c-1', node: node('t-1', 'INCIDENT') },
              { cursor: 'c-2', node: node('t-2', 'SUPPORT_REQUEST') },
              { cursor: 'c-3', node: node('t-3', null) },
              { cursor: 'c-4', node: node('t-4') },
            ],
          },
        },
      },
    });

    const page = await ticketService.fetchTicketsPage({ statusIds: ['st-1'], page: FIRST_PAGE, withType: true });

    expect(page.dialogs.map(dialog => dialog.type)).toEqual(['INCIDENT', 'SUPPORT_REQUEST', undefined, undefined]);
  });
});

describe('the board lane and the tickets nobody has (CU-17tkuw6b73x)', () => {
  beforeEach(() => {
    spies.post.mockReset();
    spies.post.mockResolvedValue(EMPTY_PAGE);
  });
  const lane = { statusId: 'st-1', limit: 20 };
  const page = { statusIds: ['st-1'], page: FIRST_PAGE };

  it('reads a lane by one filter variable, with every filter of the board', async () => {
    await ticketService.fetchBoardColumnByStatusId({
      ...lane,
      cursor: 'c-1',
      search: 'printer',
      organizationIds: ['org-1'],
      assigneeIds: ['u-1'],
      tagIds: ['tag-1'],
      unreadOnly: true,
      activity: ['STALE'],
    });

    expect(sentBody()).toEqual({
      query: GET_BOARD_COLUMN_TICKETS_QUERY,
      variables: {
        filter: {
          statusIds: ['st-1'],
          organizationIds: ['org-1'],
          assigneeIds: ['u-1'],
          tagIds: ['tag-1'],
          hasUnreadNotifications: true,
          activity: ['STALE'],
        },
        limit: 20,
        cursor: 'c-1',
        search: 'printer',
      },
    });
  });

  it.each([
    ['a lane', (assigneeIds?: string[]) => ticketService.fetchBoardColumnByStatusId({ ...lane, assigneeIds })],
    ['the table', (assigneeIds?: string[]) => ticketService.fetchTicketsPage({ ...page, assigneeIds })],
  ])('asks %s for nobody’s tickets by a key of its own, beside the people’s', async (_list, read) => {
    await read([UNASSIGNED]);
    expect(sentFilter()).toEqual({ statusIds: ['st-1'], unassigned: true });

    await read(['u-me', UNASSIGNED]);
    expect(sentFilter()).toEqual({ statusIds: ['st-1'], assigneeIds: ['u-me'], unassigned: true });
  });

  // A saas-ai-agent without the field refuses a request that names it, in its document or in its variables.
  it.each([
    ['a lane', (assigneeIds?: string[]) => ticketService.fetchBoardColumnByStatusId({ ...lane, assigneeIds })],
    ['the table', (assigneeIds?: string[]) => ticketService.fetchTicketsPage({ ...page, assigneeIds })],
  ])('never names the key to %s while the filter is off', async (_list, read) => {
    for (const assigneeIds of [undefined, [], ['u-me']]) {
      await read(assigneeIds);
      expect(JSON.stringify(sentBody())).not.toMatch(/unassigned/i);
    }
  });
});
