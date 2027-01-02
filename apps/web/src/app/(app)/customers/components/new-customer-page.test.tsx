/**
 * Smoke test of the customer create/edit page after the react-hook-form
 * migration, in oss-tenant mode (flat form, no tabs, no logo uploader): the
 * real form renders on first paint and waits, locked, for the record; the
 * seeded values reach the inputs; typing reaches the form; the mailing line
 * mirrors the physical one; an invalid Save toasts and sends nothing; a valid
 * Save sends the record. Each assertion was verified to fail with its guard
 * removed.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authSessionQueryKey } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { routes } from '@/lib/routes';
import { NewCustomerPage } from './new-customer-page';

type ApiResponse = { ok: boolean; data?: unknown; error?: string; status?: number };

const spies = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
  toast: vi.fn<(options: Record<string, unknown>) => void>(),
  leavePage: vi.fn<(router: unknown, href: string) => void>(),
  post: vi.fn<(url: string, body?: { query?: string }) => Promise<ApiResponse>>(),
  put: vi.fn<(url: string, body: unknown) => Promise<ApiResponse>>(),
}));

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: spies.replace, back: vi.fn() }),
  usePathname: () => '/customers/edit',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: spies.toast, dismiss: vi.fn() }),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  leavePage: spies.leavePage,
}));

vi.mock('@/lib/upload-with-auth', () => ({ uploadWithAuth: vi.fn(), deleteWithAuth: vi.fn() }));

// The customer device guardrails block reaches the Relay-backed remote access
// policy client: its `graphql` tags need the Relay transform, which vitest has
// no equivalent of, and the Relay environment reads the request timeout from
// the api-client at load. Neither runs in this test.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: spies.put, get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));

// The lib measures text for truncation tooltips and reads viewport queries; jsdom has neither.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const RECORD = {
  id: 'org-1',
  organizationId: 'org-1',
  name: 'TechFlow Solutions',
  websiteUrl: 'techflow.com',
  notes: 'Enterprise client',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  contactInformation: {
    contacts: [{ contactName: 'Jane Doe', title: 'IT Manager', phone: '+1-555-0123', email: 'jane@acme.com' }],
    physicalAddress: { street1: '1 Main St' },
    mailingAddress: null,
  },
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function settle(ms = 30) {
  await act(async () => {
    await sleep(ms);
  });
}

// Waits for the state the next step needs, not a fixed time: on a loaded machine the record query, its seed and the
// Save chain took longer than any fixed pause, and the assertions read the form before it got there.
async function settleUntil(ready: () => boolean, what: string) {
  const deadline = Date.now() + 4_000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await settle(10);
  }
}

function render(organizationId: string | null) {
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <NewCustomerPage organizationId={organizationId} />
      </QueryClientProvider>,
    );
  });
}

const input = (placeholder: string) => {
  const element = container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`);
  if (!element) throw new Error(`No input with placeholder ${placeholder}`);
  return element;
};

const saveButton = () => {
  const button = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Save Customer');
  if (!button) throw new Error('Save button not rendered');
  return button;
};

// The record arrives in one commit: seeded values, unlocked fields and Save together.
const recordLoaded = () => settleUntil(() => !saveButton().disabled, 'the record to unlock Save');

// React listens to the native `input` event; the value setter must be the prototype's, not React's tracked one.
function type(element: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function clickSave(done: () => boolean, what: string) {
  await act(async () => {
    saveButton().click();
    await sleep(10);
  });
  await settleUntil(done, what);
}

const organizationRequests = () => spies.post.mock.calls.filter(([url]) => url === '/api/organizations');
const lastToast = () => spies.toast.mock.calls.at(-1)?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  customers.limit = 'every';
  window.__ENV = { NEXT_PUBLIC_APP_MODE: 'oss-tenant' } as unknown as typeof window.__ENV;
  window.matchMedia = (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as unknown as typeof window.matchMedia;
  spies.post.mockImplementation((_url, body) =>
    Promise.resolve(
      body?.query?.includes('organizationByOrganizationId')
        ? { ok: true, data: { data: { organizationByOrganizationId: RECORD } } }
        : { ok: true, data: { organizationId: 'new-1' } },
    ),
  );
  spies.put.mockImplementation(() => Promise.resolve({ ok: true, data: {} }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  window.__ENV = {} as unknown as typeof window.__ENV;
});

describe('NewCustomerPage (edit)', () => {
  it('renders the locked form first, then the seeded values, then unlocks Save', async () => {
    render('org-1');
    expect(input('Customer Name').disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);

    await recordLoaded();

    expect(input('Customer Name').value).toBe('TechFlow Solutions');
    expect(input('Customer Name').disabled).toBe(false);
    expect(saveButton().disabled).toBe(false);
  });

  it('mirrors the physical address into the disabled mailing line while the box is on', async () => {
    render('org-1');
    await recordLoaded();
    const mailing = () => input('123 Main St, City, State, ZIP');
    const physical = container.querySelectorAll<HTMLInputElement>(
      'input[placeholder="123 Main St, City, State, ZIP"]',
    )[0];

    expect(mailing().value).toBe('1 Main St');
    type(physical, '2 Elm St');

    const mailingInput = container.querySelectorAll<HTMLInputElement>(
      'input[placeholder="123 Main St, City, State, ZIP"]',
    )[1];
    expect(mailingInput.value).toBe('2 Elm St');
    expect(mailingInput.disabled).toBe(true);
  });

  it('saves what was typed and hands the whole contact list back', async () => {
    render('org-1');
    await recordLoaded();
    type(input('Customer Name'), 'Edited');

    await clickSave(() => spies.leavePage.mock.calls.length > 0, 'the save to navigate back');

    expect(spies.put).toHaveBeenCalledTimes(1);
    expect(spies.put.mock.calls[0][1]).toMatchObject({
      name: 'Edited',
      contactInformation: { contacts: RECORD.contactInformation.contacts },
    });
    expect(spies.leavePage).toHaveBeenCalledWith(expect.anything(), routes.customers.details('org-1'));
  });
});

describe('NewCustomerPage for a person limited to some customers (CU-17tkuw6b742)', () => {
  const noRecord = () =>
    spies.post.mockResolvedValue({ ok: true, data: { data: { organizationByOrganizationId: null } } });

  it('a customer out of their reach is not found, with nothing to fill in or save', async () => {
    customers.limit = 'limited';
    noRecord();
    render('org-2');
    await settleUntil(() => !!container.textContent?.includes('Customer not found'), 'the not found screen');
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).not.toContain('Save Customer');
  });

  it('a person with every customer keeps the locked form', async () => {
    noRecord();
    render('org-2');
    await settle(50);
    expect(container.textContent).not.toContain('Customer not found');
    expect(saveButton().disabled).toBe(true);
  });

  it.each([
    ['limited', 1],
    ['every', 0],
  ] as const)('a customer made by a person with "%s" re-reads /me %i times', async (limit, times) => {
    customers.limit = limit;
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const reads = () => invalidate.mock.calls.filter(([filters]) => filters?.queryKey === authSessionQueryKey).length;
    render(null);
    await settle();
    type(input('Customer Name'), 'New One');
    await clickSave(() => organizationRequests().length > 0, 'the create request');
    await settle();
    expect(reads()).toBe(times);
  });
});

describe('NewCustomerPage (create)', () => {
  it('starts with one contact row, adds another on Add Contact and removes it again', async () => {
    render(null);
    await settle();
    const rows = () => container.querySelectorAll('input[placeholder="Jane Doe"]').length;
    const button = (name: string) =>
      [...container.querySelectorAll('button')].find(
        b => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
      );
    expect(rows()).toBe(1);

    await act(async () => {
      button('Add Contact')?.click();
      await sleep(10);
    });
    expect(rows()).toBe(2);

    await act(async () => {
      [...container.querySelectorAll('button')]
        .filter(b => b.getAttribute('aria-label') === 'Remove contact')[1]
        ?.click();
      await sleep(10);
    });
    expect(rows()).toBe(1);
  });

  it('lets the user type straight away and refuses an empty name with a toast', async () => {
    render(null);
    await settle();
    expect(input('Customer Name').disabled).toBe(false);
    expect(saveButton().disabled).toBe(false);

    await clickSave(() => spies.toast.mock.calls.length > 0, 'the validation toast');

    expect(lastToast()).toMatchObject({ title: 'Cannot save yet' });
    expect(String(lastToast()?.description)).toContain('Customer name is required');
    expect(container.querySelector('[data-invalid]')).not.toBeNull();
    expect(organizationRequests()).toHaveLength(0);
  });
});
