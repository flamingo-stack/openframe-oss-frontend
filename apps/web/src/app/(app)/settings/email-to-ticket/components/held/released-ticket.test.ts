import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readReleasedTicket, releasedToast } from './released-ticket';

const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock('react-relay', () => ({ fetchQuery, graphql: () => ({}) }));
vi.mock('@/lib/relay', () => ({ getRelayEnvironment: () => ({}) }));

const answer = (node: unknown) => ({ toPromise: () => Promise.resolve({ node }) });

beforeEach(() => fetchQuery.mockReset());

describe('readReleasedTicket', () => {
  it('reads the ticket a release joined', async () => {
    fetchQuery.mockReturnValue(
      answer({ id: 'h-1', resolution: { appendedToExisting: true, ticket: { ticketNumber: 106, title: 'Printer' } } }),
    );

    await expect(readReleasedTicket('h-1')).resolves.toEqual({ ref: '106: Printer', appended: true });
    expect(fetchQuery).toHaveBeenCalledWith({}, expect.anything(), { id: 'h-1' }, { fetchPolicy: 'network-only' });
  });

  it('is null when the row names no ticket, and when the read fails', async () => {
    fetchQuery.mockReturnValue(answer({ id: 'h-1', resolution: { appendedToExisting: false, ticket: null } }));
    await expect(readReleasedTicket('h-1')).resolves.toBeNull();

    fetchQuery.mockReturnValue({ toPromise: () => Promise.reject(new Error('502')) });
    await expect(readReleasedTicket('h-1')).resolves.toBeNull();
  });
});

describe('releasedToast', () => {
  it('says the email joined an existing ticket, and which', () => {
    expect(releasedToast({ ref: '106: Printer', appended: true })).toEqual({
      title: 'Added to an existing ticket',
      description: 'The email belongs to the thread of ticket 106: Printer, so it joined that ticket as a message.',
    });
  });

  it('names the new ticket', () => {
    expect(releasedToast({ ref: '107: Printer', appended: false })).toEqual({
      title: 'Ticket created',
      description: 'The email is now ticket 107: Printer.',
    });
  });

  it('claims no new ticket when it cannot tell', () => {
    expect(releasedToast(null).title).toBe('Email released');
  });
});
