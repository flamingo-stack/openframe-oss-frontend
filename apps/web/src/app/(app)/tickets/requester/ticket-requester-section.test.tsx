/**
 * The ticket page's Requester section (17tkuw6e7w3): with the client identity gate off nothing is drawn and nothing is
 * asked for; on, the person, how we know, Open User and the other open tickets, "Requester unknown" when there is none,
 * no Open User for a removed contact, and Remove Requester clears it through `unlinkRequesterFromTicket`. Without
 * Manage on Tickets (RBAC) Change Requester is drawn disabled with the reason.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketRequesterTicket } from './ticket-requester-query';
import { TicketRequesterSection } from './ticket-requester-section';

const spies = vi.hoisted(() => ({ post: vi.fn(), toast: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast: spies.toast }),
}));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({
    data: {
      snapshot: [
        { id: 'st-open', kind: 'CUSTOM' },
        { id: 'st-resolved', kind: 'RESOLVED' },
        { id: 'st-archived', kind: 'ARCHIVED' },
      ],
    },
  }),
}));
// The picker reads people through Relay; these cases never open its list.
// The picker reads people through Relay; this test is about the section, so the picker is a stand-in.
vi.mock('./requester-picker', () => ({ RequesterPicker: () => null }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tickets/dialog',
  useSearchParams: () => new URLSearchParams(),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const PRIYA: TicketRequesterTicket = {
  id: 'VGlja2V0OnQtMQ==',
  ticketId: 't-1',
  organizationId: 'org-nw',
  requesterSource: 'TECHNICIAN_PICK',
  requesterPerson: {
    profileId: 'person-1',
    displayName: 'Priya Raman',
    jobTitle: 'Operations Manager',
    email: 'p.raman@northwind.co',
    phones: [{ number: '+44 7700 900412', type: 'MOBILE' }],
  },
};

function answer(data: unknown) {
  return { ok: true, data: { data } };
}

/** The ai-agent: the ticket's requester, the person's open tickets, and the writes. */
function serve(ticket: TicketRequesterTicket | null) {
  spies.post.mockImplementation(async (_url: string, body: { query: string }) => {
    if (body.query.includes('GetTicketRequester')) return answer({ ticket });
    if (body.query.includes('GetRequesterOpenTickets')) {
      return answer({
        tickets: {
          edges: [
            { node: { ticketId: 't-1', ticketNumber: 1047, title: 'Depot printer prints blank pages' } },
            { node: { ticketId: 't-2', ticketNumber: 1042, title: 'New starter needs a laptop' } },
          ],
          filteredCount: 2,
        },
      });
    }
    if (body.query.includes('UnlinkTicketRequester')) {
      return answer({ unlinkRequesterFromTicket: { ticket: { id: 't-1' }, userErrors: [] } });
    }
    throw new Error(`unexpected request ${body.query}`);
  });
}

function sent(name: string) {
  return spies.post.mock.calls.filter(([, body]) => (body as { query: string }).query.includes(name));
}

let container: HTMLDivElement;
let root: Root;

async function render(gate: 'on' | 'off' | 'loading', met = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <TicketRequesterSection ticketId="t-1" gate={gate} requires={{ met, reason: 'Needs Manage on Tickets' }} />
      </QueryClientProvider>,
    );
  });
}

/** Lets the reads answer until `done` holds (react-query resolves on later ticks). */
async function until(done: () => boolean) {
  for (let tick = 0; tick < 50 && !done(); tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
  expect(done()).toBe(true);
}

function text(): string {
  return container.textContent ?? '';
}

function link(name: string): HTMLAnchorElement | undefined {
  return [...container.querySelectorAll('a')].find(anchor => anchor.textContent?.includes(name));
}

function button(name: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === name);
}

beforeEach(() => {
  spies.post.mockReset();
  spies.toast.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TicketRequesterSection', () => {
  it('draws nothing and asks for nothing with the gate off', async () => {
    serve(PRIYA);
    await render('off');

    expect(container.innerHTML).toBe('');
    expect(spies.post).not.toHaveBeenCalled();
  });

  it('draws its loading form and asks for nothing while the gate has not answered', async () => {
    serve(PRIYA);
    await render('loading');

    expect(text()).toContain('Requester');
    expect(text()).toContain('How we know');
    expect(text()).not.toContain('Priya Raman');
    expect(spies.post).not.toHaveBeenCalled();
  });

  it('shows the person, how we know, Open User and the other open tickets, this one left out', async () => {
    serve(PRIYA);
    await render('on');
    await until(() => !!link('1042: New starter needs a laptop'));

    expect(text()).toContain('Requester');
    expect(text()).toContain('Priya Raman');
    expect(text()).toContain('Operations Manager');
    expect(text()).toContain('+44 7700 900412');
    expect(text()).toContain('Picked by a technician');
    expect(link('Open User')?.getAttribute('href')).toBe('/users/details?id=person-1');
    expect(link('1042: New starter needs a laptop')?.getAttribute('href')).toBe('/tickets/dialog?id=t-2');
    expect(text()).not.toContain('1047: Depot printer');
    expect(button('Change Requester')).toBeDefined();
    // The open tickets are asked for by the person, in the open statuses only, under a variable the gateway lets
    // through (not `profileId`).
    const [, body] = sent('GetRequesterOpenTickets')[0] as [string, { variables: Record<string, unknown> }];
    expect(body.variables).toMatchObject({ personIds: ['person-1'], statusIds: ['st-open'] });
    expect(JSON.stringify(body.variables)).not.toContain('profileId');
  });

  it('reads "Requester unknown" for a ticket with none, offers Set Requester and asks for no open tickets', async () => {
    serve({ ...PRIYA, requesterSource: null, requesterPerson: null });
    await render('on');
    await until(() => text().includes('Requester unknown'));

    expect(text()).toContain('Requester unknown');
    expect(link('Open User')).toBeUndefined();
    expect(button('Set Requester')).toBeDefined();
    expect(sent('GetRequesterOpenTickets')).toHaveLength(0);
  });

  it('shows a removed contact’s stored name and phone, with no user page to open', async () => {
    serve({
      ...PRIYA,
      requesterSource: 'EMAIL_SENDER',
      requesterPerson: {
        profileId: null,
        displayName: 'Tom Hale',
        jobTitle: null,
        email: null,
        phones: [{ number: '+44 7700 900111', type: null }],
      },
    });
    await render('on');
    await until(() => text().includes('Tom Hale'));

    expect(text()).toContain('Tom Hale');
    expect(text()).toContain('+44 7700 900111');
    expect(text()).toContain('Contact removed');
    expect(link('Open User')).toBeUndefined();
    expect(link('Tom Hale')).toBeUndefined();
  });

  it('offers Retry when the requester cannot be read', async () => {
    spies.post.mockResolvedValue({ ok: true, data: { errors: [{ message: 'Field requesterPerson is undefined' }] } });
    await render('on');
    await until(() => text().includes("Couldn't load the requester"));

    expect(button('Retry')).toBeDefined();
  });

  it('removes the requester through unlinkRequesterFromTicket, the ticket keeping its customer', async () => {
    serve(PRIYA);
    await render('on');
    await until(() => !!button('Change Requester'));

    await act(async () => button('Change Requester')?.click());
    await until(() => !!button('Remove Requester'));
    await act(async () => button('Remove Requester')?.click());
    await until(() => sent('UnlinkTicketRequester').length > 0 && spies.toast.mock.calls.length > 0);

    const [, body] = sent('UnlinkTicketRequester')[0] as [string, { variables: { input: object } }];
    expect(body.variables.input).toEqual({ id: 't-1' });
    expect(spies.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Requester removed' }));
  });

  it('draws Change Requester disabled with the reason without Manage on Tickets', async () => {
    serve(PRIYA);
    await render('on', false);
    await until(() => !!button('Change Requester'));

    expect(button('Change Requester')?.disabled).toBe(true);
    expect(button('Change Requester')?.closest('span[tabindex="0"]')).not.toBeNull();
    await act(async () => button('Change Requester')?.click());
    expect(button('Remove Requester')).toBeUndefined();
  });
});
