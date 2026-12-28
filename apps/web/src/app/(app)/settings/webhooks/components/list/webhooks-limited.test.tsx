/**
 * The Webhooks page of a person limited to some customers (CU-17tkuw6b742), over the real gates: a webhook gets the
 * events of every customer, so the person sees the list and each action, disabled with the reason, and nothing opens.
 * With every customer, or the flags off, the actions work; a person who may only look is offered none, as before.
 */

import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const enable = vi.hoisted(() => vi.fn());
const ENDPOINTS = vi.hoisted(() =>
  [
    { id: 'w1', description: 'Helpdesk', status: 'ENABLED', disabledReason: null },
    { id: 'w2', description: 'Billing', status: 'DISABLED', disabledReason: 'USER' },
  ].map(endpoint => ({
    url: `https://hooks.example.test/${endpoint.id}`,
    eventTypes: ['*'],
    disabledAt: null,
    failingSince: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    previousSecretExpiresAt: null,
    ...endpoint,
  })),
);
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  // A fragment's ref is its data here.
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useRelayEnvironment: () => ({}),
  useMutation: () => [vi.fn(), false],
  useLazyLoadQuery: () => ({ webhookEndpoints: ENDPOINTS, webhookSettings: { enabled: true, effective: {} } }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/webhooks',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../../components/api-access-tabs', () => ({ ApiAccessTabs: () => null }));
vi.mock('../../hooks/use-enable-webhook', () => ({ useEnableWebhook: () => enable }));
vi.mock('../dialogs/webhook-dialogs', () => ({
  WebhookDialogs: ({ dialog }: { dialog: { kind: string } }) => <p data-testid="dialog">{dialog.kind}</p>,
}));

import { WebhooksView } from './webhooks-view';

const REASON = 'Needs access to every customer';
const FLAGS = { 'webhooks-settings': true, 'data-table-grid': true };
const SCOPED = { ...FLAGS, roles: true, 'roles-customer-scope': true };

const cell = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-grid-body] [data-grid-col]')].find(element =>
    element.textContent?.includes(text),
  );
const addButtons = () =>
  [...document.querySelectorAll('button')].filter(element => element.textContent?.trim() === 'Add Webhook');
const isOff = (element: HTMLButtonElement) => element.disabled || element.getAttribute('aria-disabled') === 'true';
const dialog = () => document.querySelector('[data-testid="dialog"]')?.textContent ?? null;
const menuTrigger = (name: string) =>
  cell(name)?.parentElement?.querySelector<HTMLButtonElement>('button[aria-label="More actions"]') ?? null;
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 30))));
/** Opens a webhook's menu the keyboard's way: Enter on its focused button. */
async function openMenu(name: string) {
  const trigger = menuTrigger(name);
  if (!trigger) throw new Error(`no menu on "${name}"`);
  act(() => trigger.focus());
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
  await settle();
  return menuItems();
}
async function open() {
  mount(<WebhooksView />);
  await settle();
}

beforeEach(() => {
  stubLayoutApis();
  enable.mockReset();
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test' } as never });
  person.me = limitedTo('own');
  answerFeatureFlags(SCOPED);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

it('limited: the list is there, Add Webhook is disabled, and a row opens nothing', async () => {
  await open();
  expect(cell('Helpdesk')).toBeDefined();
  expect(addButtons().length).toBeGreaterThan(0);
  expect(addButtons().every(isOff)).toBe(true);
  act(() => addButtons()[0].click());
  act(() => cell('Helpdesk')?.click());
  expect(dialog()).toBeNull();
});

it.each([
  ['Helpdesk', ['Edit', 'Send Test Event', 'Signing Secret', 'Regenerate Secret', 'Disable', 'Delete']],
  ['Billing', ['Edit', 'Send Test Event', 'Signing Secret', 'Regenerate Secret', 'Enable', 'Delete']],
])('limited: every action of %s is in its menu, disabled with the reason', async (name, labels) => {
  await open();
  const items = await openMenu(name);
  expect(items).toHaveLength(labels.length);
  labels.forEach((label, index) => {
    expect(items[index].textContent).toContain(label);
    expect(items[index].getAttribute('aria-disabled')).toBe('true');
  });
  // The reason a row reads; the webhook that is off says first that its test needs it on.
  expect(items.filter(item => item.textContent?.includes(REASON)).length).toBeGreaterThanOrEqual(labels.length - 1);
  for (const item of items) await act(async () => item.click());
  expect(dialog()).toBeNull();
  expect(enable).not.toHaveBeenCalled();
});

it('limited: Escape closes the menu and gives the focus back to its button', async () => {
  await open();
  const trigger = menuTrigger('Helpdesk');
  await openMenu('Helpdesk');
  await act(async () => {
    (document.activeElement ?? document).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  await settle();
  expect(menuItems()).toHaveLength(0);
  expect(document.activeElement).toBe(trigger);
});

it.each([
  ['with every customer', () => void (person.me = everythingBut())],
  ['limited, the customer scope off', () => answerFeatureFlags({ ...SCOPED, 'roles-customer-scope': false })],
])('%s: the actions work', async (_name, change) => {
  change();
  await open();
  expect(addButtons().some(isOff)).toBe(false);
  act(() => cell('Helpdesk')?.click());
  expect(dialog()).toBe('edit');
  const items = await openMenu('Billing');
  expect(items.some(item => item.textContent?.includes(REASON))).toBe(false);
  await act(async () => items.find(item => item.textContent === 'Enable')?.click());
  expect(enable).toHaveBeenCalledTimes(1);
});

it('limited and only looking, or visiting as a super user: no actions at all, as before', async () => {
  person.me = { ...limitedTo('own'), permissions: everythingBut('SETTINGS_MANAGE').permissions };
  await open();
  expect(addButtons()).toEqual([]);
  expect(menuTrigger('Helpdesk')).toBeNull();
  unmountAll();

  person.me = limitedTo('own');
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test', isSuperUser: true } as never });
  await open();
  expect(addButtons()).toEqual([]);
  expect(menuTrigger('Helpdesk')).toBeNull();
});

it('visiting as a super user, with every customer: a row opens nothing', async () => {
  person.me = everythingBut();
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test', isSuperUser: true } as never });
  await open();
  act(() => cell('Helpdesk')?.click());
  expect(dialog()).toBeNull();
});
