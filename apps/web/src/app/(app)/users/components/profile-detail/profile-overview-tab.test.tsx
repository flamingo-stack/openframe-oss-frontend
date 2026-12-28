/**
 * The Overview of a person (Figma "IAM 20261225", 3.1, 3.6, 3.12, 4.3, 7.1): the contact, a card per directory, and the
 * summary. RBAC (CU-17tkuw6b73x): the open tickets are read under Tickets, so without View on Tickets there is no such
 * row and nothing is asked.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({
  gate: 'allowed',
  tickets: vi.fn(),
  join: null as unknown,
  live: {} as object,
  reading: false,
}));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  readInlineData: (_fragment: unknown, key: unknown) => key,
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: () => ({ data: seen.live, isLoading: seen.reading, refetch: vi.fn() }),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionGate: () => seen.gate }));
vi.mock('../../../tickets/requester/use-ticket-requester', () => ({
  useRequesterOpenTickets: (id: string, options: { enabled: boolean }) => {
    seen.tickets(id, options);
    return { data: options.enabled ? { filteredCount: 2 } : undefined, isLoading: false };
  },
}));
vi.mock('./use-profile-join', () => ({ useProfileJoin: () => seen.join }));

import { ProfileOverviewTab } from './profile-overview-tab';

let container: HTMLDivElement;
let root: Root;

const M365 = {
  id: 'a-1',
  source: 'MICROSOFT_365',
  email: 'p.raman@northwind.example',
  signInName: 'p.raman@northwind.example',
  status: 'ACTIVE',
  statusReason: null,
  statusDetail: null,
  lastSignInAt: null,
  signInData: 'READ',
  secondFactor: 'ENROLLED',
  topAdmin: 'NO',
  directoryCreatedAt: '2024-03-01T10:00:00Z',
};
/** What Microsoft 365 answers when it is asked for the account live. */
const DETAILS = {
  otherAdminRoles: [],
  department: 'Operations' as string | null,
  manager: { displayName: 'Helen Marsh', email: 'h.marsh@northwind.example' } as object | null,
};
const machine = (id: string) => ({
  machine: { machineId: id, nickname: null, displayName: `NW-${id}`, hostname: null },
});
const PRIYA = {
  id: 'p-1',
  email: 'p.raman@northwind.example',
  aliases: ['priya.r@northwind.example', 'pr@northwind.example'],
  otherNames: [],
  jobTitle: 'Operations Manager',
  notes: null,
  phones: [{ number: '+44 7700 900412', type: 'MOBILE' }],
  deprovisionedSince: null,
  notAPerson: false,
  customers: [{ organizationId: 'org-nw', name: 'Northwind Logistics' }],
  directoryAccounts: [M365],
  linkedAccounts: [{ system: 'MICROSOFT_365', state: 'ACTIVE' }],
  devices: [machine('LT-0455'), machine('PH-0112')],
};

/** Each card's text by its title. */
const cards = () =>
  Object.fromEntries(
    [...container.querySelectorAll('section')].map(section => [
      section.querySelector('h2')?.textContent ?? '',
      section.querySelector('h2')?.nextElementSibling?.textContent ?? '',
    ]),
  );

function render(overrides: Partial<Record<keyof typeof PRIYA, unknown>> = {}) {
  act(() => root.render(<ProfileOverviewTab profile={{ ...PRIYA, ...overrides } as never} />));
  return cards();
}

const link = (text: string) => [...container.querySelectorAll('a')].find(a => a.textContent === text);

beforeEach(() => {
  seen.gate = 'allowed';
  seen.tickets.mockReset();
  seen.join = null;
  seen.live = { directoryAccount: { details: DETAILS } };
  seen.reading = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ProfileOverviewTab', () => {
  it('shows the contact, the directory and the summary, each value once', () => {
    const drawn = render();
    expect(Object.keys(drawn)).toEqual(['Contact', 'Microsoft 365', 'Summary']);
    expect(drawn.Contact).toContain('priya.r@northwind.example +1');
    expect(drawn.Contact).toContain('+44 7700 900412');
    expect(drawn['Microsoft 365']).toContain('Admin Role');
    expect(drawn.Summary).toContain('NW-LT-0455 +1');
    expect(link('Northwind Logistics')?.getAttribute('href')).toBe('/customers/details?id=org-nw');
    expect(link('NW-LT-0455 +1')?.getAttribute('href')).toBe('/users/details?id=p-1&tab=accounts');
    expect(link('2')?.getAttribute('href')).toBe('/users/details?id=p-1&tab=tickets');
  });

  it('leaves out what a contact has no value for', () => {
    const drawn = render({ aliases: [], phones: [], linkedAccounts: [], directoryAccounts: [], devices: [] });
    expect(Object.keys(drawn)).toEqual(['Contact', 'Summary']);
    expect(drawn.Contact).not.toContain('Also Known As');
    expect(drawn.Summary).toContain('Not linked');
    expect(drawn.Summary).not.toContain('Devices');
  });

  it('has the department and the manager after the admin role, on Microsoft 365 only', () => {
    const google = { ...M365, id: 'a-2', source: 'GOOGLE_WORKSPACE' };
    const drawn = render({ directoryAccounts: [M365, google] });
    expect(drawn['Microsoft 365']).toMatch(/Admin RoleOperationsDepartmentHelen MarshManager.*Created$/);
    expect(drawn['Google Workspace']).toMatch(/Admin Role.*Created$/);
    expect(drawn['Google Workspace']).not.toMatch(/Department|Manager/);
  });

  it('says a directory value is empty, or that it could not be read, and keeps the rest of the card', () => {
    seen.live = { directoryAccount: { details: { ...DETAILS, department: null, manager: null } } };
    expect(render()['Microsoft 365']).toContain('—Department—Manager');

    seen.live = {};
    const failed = render()['Microsoft 365'];
    expect(failed).toContain('Not availableAdmin RoleNot availableDepartmentNot availableManager');
    expect(failed).toContain('ActiveStatus');
  });

  it('waits for the directory in the live cells alone', () => {
    seen.reading = true;
    seen.live = {};
    const drawn = render()['Microsoft 365'];
    expect(drawn).toContain('ActiveStatus');
    expect(drawn).toContain('Department');
    expect(drawn).not.toContain('Not available');
  });

  it('names a manager with no name by their address', () => {
    seen.live = {
      directoryAccount: { details: { ...DETAILS, manager: { displayName: null, email: 'h.marsh@northwind.example' } } },
    };
    expect(render()['Microsoft 365']).toContain('h.marsh@northwind.exampleManager');
  });

  it('leads to the first of several customers, and names them all in its tooltip', () => {
    const customers = [
      { organizationId: 'org-nw', name: 'Northwind Logistics' },
      { organizationId: 'org-acme', name: 'Acme' },
    ];
    expect(render({ customers }).Summary).toContain('Northwind Logistics +1Customer');
    const customer = link('Northwind Logistics +1');
    expect(customer?.getAttribute('href')).toBe('/customers/details?id=org-nw');
    act(() => customer?.focus());
    expect(document.body.textContent).toContain('Northwind Logistics, Acme');
  });

  it('tells two accounts of one directory apart by their address', () => {
    const second = { ...M365, id: 'a-2', email: 'priya@acme.example', signInName: 'priya@acme.example' };
    expect(Object.keys(render({ directoryAccounts: [M365, second] }))).toEqual([
      'Contact',
      'Microsoft 365, p.raman@northwind.example',
      'Microsoft 365, priya@acme.example',
      'Summary',
    ]);
  });

  it('has no directory card for a deleted person or one in Left out', () => {
    expect(render({ deprovisionedSince: '2026-12-01T10:00:00Z' })).not.toHaveProperty('Microsoft 365');
    expect(cards().Summary).toContain('Deprovisioned Since');
    expect(render({ notAPerson: true })).not.toHaveProperty('Microsoft 365');
    expect(cards().Summary).toContain('Left out');
  });

  it('names the profile joined into this one, and by whom where that is known', () => {
    seen.join = { foldedName: 'P. Raman', at: '2026-12-02T10:00:00Z', actorName: 'Kai Novak' };
    expect(render().Summary).toMatch(/Joined With P\. Raman.*Kai Novak|Kai Novak.*Joined With P\. Raman/);
    seen.join = { foldedName: 'P. Raman', at: '2026-12-02T10:00:00Z', actorName: null };
    expect(render().Summary).not.toContain('Joined By');
  });

  it('neither shows nor asks for the open tickets without View on Tickets', () => {
    seen.gate = 'denied';
    expect(render().Summary).not.toContain('Open Tickets');
    expect(seen.tickets).not.toHaveBeenCalled();

    seen.gate = 'loading';
    expect(render().Summary).toContain('Open Tickets');
    expect(seen.tickets.mock.calls.every(([, options]) => options.enabled === false)).toBe(true);
  });

  it('draws the two cards every person has while the person is read', () => {
    act(() => root.render(<ProfileOverviewTab profile={null} />));
    expect(Object.keys(cards())).toEqual(['Contact', 'Summary']);
    expect(seen.tickets).not.toHaveBeenCalled();
  });
});
