/**
 * The ticket page's Requester section (17tkuw6e7w3, 17tkuw6hrej): with the client identity gate off nothing is drawn and
 * nothing is asked for; on, the person, how we know them and the numbers of their other open tickets, "Requester unknown"
 * when there is none, no user page for a removed contact. The one thing it changes: Add Contact on a ticket from email
 * with no requester (Figma IAM, 8.5) makes the sender a contact and then the ticket's requester.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketRequesterTicket } from './ticket-requester-query';
import { TicketRequesterSection } from './ticket-requester-section';

const spies = vi.hoisted(() => ({ post: vi.fn(), createContact: vi.fn(), toast: vi.fn(), push: vi.fn() }));
const access = vi.hoisted(() => ({ contacts: true }));

vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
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
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [spies.createContact, false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: spies.toast }),
}));
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePermissionRequirement: () => ({ met: access.contacts, reason: 'Needs Manage on Cloud tenants' }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: spies.push, replace: vi.fn() }),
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

const UNKNOWN: TicketRequesterTicket = { ...PRIYA, requesterSource: null, requesterPerson: null };

/** A ticket from email, for someone who may change tickets. */
const FROM_EMAIL = {
  senderAddress: 'm.ortiz@northwind.co',
  requires: { met: true, reason: 'Needs Manage on Tickets' },
};

function answer(data: unknown) {
  return { ok: true, data: { data } };
}

/** What the next `updateTicket` is refused with. */
let refusal: { code: string; message: string } | null = null;

/** The ai-agent: the ticket's requester, the person's open tickets and the ticket's update. */
function serve(ticket: TicketRequesterTicket | null) {
  spies.post.mockImplementation(async (_url: string, body: { query: string }) => {
    if (body.query.includes('UpdateTicket')) {
      return answer({ updateTicket: { ticket: { id: 't-1' }, userErrors: refusal ? [refusal] : [] } });
    }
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
    throw new Error(`unexpected request ${body.query}`);
  });
}

function sent(name: string) {
  return spies.post.mock.calls.filter(([, body]) => (body as { query: string }).query.includes(name));
}

let container: HTMLDivElement;
let root: Root;

async function render(
  gate: 'on' | 'off' | 'loading',
  addContact: ComponentProps<typeof TicketRequesterSection>['addContact'] = null,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <TicketRequesterSection ticketId="t-1" gate={gate} addContact={addContact} />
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

/** Types into a field the way React hears it. */
function type(placeholder: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(`[role="dialog"] input[placeholder="${placeholder}"]`);
  if (!field) throw new Error(`no field ${placeholder}`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Opens Add Contact, names the person and presses the window's own Add Contact. */
async function addContactNamed(name: string) {
  await act(async () => button('Add Contact')?.click());
  await act(async () => type('First and last name', name));
  await act(async () => {
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find(each => each.textContent === 'Add Contact')
      ?.click();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

/** `createContact` lands: the new profile, by its global id. */
async function contactLands() {
  const profile = { id: btoa('Profile:person-9'), displayName: 'Maria Ortiz', customers: [{ name: 'Northwind' }] };
  await act(async () => {
    spies.createContact.mock.calls[0]?.[0].onCompleted({ createContact: { profile, userErrors: [] } });
  });
}

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockReset();
  access.contacts = true;
  refusal = null;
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

  it('draws nothing and asks for nothing while the gate has not answered: where it is off it would go again', async () => {
    serve(PRIYA);
    await render('loading');

    expect(container.innerHTML).toBe('');
    expect(spies.post).not.toHaveBeenCalled();
  });

  it('shows the person, how we know them and the numbers of their other open tickets, this one left out', async () => {
    serve(PRIYA);
    await render('on');
    await until(() => !!link('1042'));

    expect(text()).toContain('Requester');
    expect(text()).toContain('Priya Raman');
    expect(text()).toContain('Operations Manager');
    expect(text()).toContain('+44 7700 900412');
    expect(text()).toContain('How We Know');
    expect(text()).toContain('Picked by technician');
    expect(link('Priya Raman')?.getAttribute('href')).toBe('/users/details?id=person-1');
    expect(link('1042')?.getAttribute('href')).toBe('/tickets/dialog?id=t-2');
    expect(text()).not.toContain('New starter needs a laptop');
    expect(text()).not.toContain('1047');
    expect(container.querySelector('button')).toBeNull();
    // The open tickets are asked for by the person, in the open statuses only, under a variable the gateway lets
    // through (not `profileId`).
    const [, body] = sent('GetRequesterOpenTickets')[0] as [string, { variables: Record<string, unknown> }];
    expect(body.variables).toMatchObject({ personIds: ['person-1'], statusIds: ['st-open'] });
    expect(JSON.stringify(body.variables)).not.toContain('profileId');
  });

  it('reads "Requester unknown" for a ticket with none, and asks for no open tickets', async () => {
    serve(UNKNOWN);
    await render('on');
    await until(() => text().includes('Requester unknown'));

    expect(text()).toContain('Requester unknown');
    expect(container.querySelector('a, button')).toBeNull();
    expect(sent('GetRequesterOpenTickets')).toHaveLength(0);
  });

  it('offers no Add Contact on a ticket from email that has its requester', async () => {
    serve(PRIYA);
    await render('on', FROM_EMAIL);
    await until(() => !!link('1042'));

    expect(button('Add Contact')).toBeUndefined();
  });

  it('adds the sender as a contact of the ticket’s customer, then sets them as the requester and stays here', async () => {
    serve(UNKNOWN);
    await render('on', FROM_EMAIL);
    await until(() => !!button('Add Contact'));
    await addContactNamed('Maria Ortiz');

    expect(spies.createContact.mock.calls[0]?.[0].variables.input).toMatchObject({
      organizationId: 'org-nw',
      displayName: 'Maria Ortiz',
      email: 'm.ortiz@northwind.co',
    });
    expect(sent('UpdateTicket')).toHaveLength(0);

    serve({
      ...UNKNOWN,
      requesterSource: 'TECHNICIAN_PICK',
      requesterPerson: {
        profileId: 'person-9',
        displayName: 'Maria Ortiz',
        jobTitle: null,
        email: 'm.ortiz@northwind.co',
        phones: [],
      },
    });
    await contactLands();
    await until(() => !!link('Maria Ortiz'));

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const [, body] = sent('UpdateTicket')[0] as [string, { variables: unknown }];
    expect(body.variables).toEqual({ input: { id: 't-1', requesterId: 'person-9' } });
    expect(button('Add Contact')).toBeUndefined();
    expect(spies.push).not.toHaveBeenCalled();
  });

  it('says why the new contact is not the requester when the ticket refuses them', async () => {
    serve(UNKNOWN);
    await render('on', FROM_EMAIL);
    await until(() => !!button('Add Contact'));
    await addContactNamed('Maria Ortiz');
    refusal = { code: 'TICKET_REQUESTER_OTHER_CUSTOMER', message: 'server text' };
    await contactLands();
    await until(() => spies.toast.mock.calls.length === 2);

    expect(spies.toast.mock.calls[1]?.[0]).toEqual({
      title: 'Could not set the requester',
      description: "This person is not at the ticket's customer. Pick a person at this customer.",
      variant: 'destructive',
    });
    expect(text()).toContain('Requester unknown');
    // The toast comes first: react-query runs `onError` before the mutation stops pending, so the button is back a tick later.
    await until(() => button('Add Contact')?.disabled === false);
  });

  it('sends to Edit Ticket after any other failure: the person exists by now, so adding them again is refused', async () => {
    serve(UNKNOWN);
    await render('on', FROM_EMAIL);
    await until(() => !!button('Add Contact'));
    await addContactNamed('Maria Ortiz');
    refusal = { code: 'SOMETHING_ELSE', message: 'server text' };
    await contactLands();
    await until(() => spies.toast.mock.calls.length === 2);

    expect(spies.toast.mock.calls[1]?.[0]).toMatchObject({
      title: 'Could not set the requester',
      description: 'Pick the person on Edit Ticket.',
    });
  });

  it.each([
    ['tickets', { tickets: false, contacts: true }],
    ['contacts', { tickets: true, contacts: false }],
  ])('draws Add Contact disabled for someone who may not change %s', async (_what, { tickets, contacts }) => {
    access.contacts = contacts;
    serve(UNKNOWN);
    await render('on', { ...FROM_EMAIL, requires: { ...FROM_EMAIL.requires, met: tickets } });
    await until(() => !!button('Add Contact'));

    expect(button('Add Contact')?.disabled).toBe(true);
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
    expect(link('Tom Hale')).toBeUndefined();
  });

  it('offers Retry when the requester cannot be read', async () => {
    spies.post.mockResolvedValue({ ok: true, data: { errors: [{ message: 'Field requesterPerson is undefined' }] } });
    await render('on');
    await until(() => text().includes("Couldn't load the requester"));

    expect(button('Retry')).toBeDefined();
  });
});
