/**
 * A customer's device guardrails, on the details tab and in the edit page's block: the remote access permission behind
 * `remote-access-approval` and the lock screen message behind `windows-mdm`, each drawn, read, failed and saved
 * without the other.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import type { AdminGate } from '@/app/hooks/use-admin-gate';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

interface Commit {
  variables: { organizationId: string; message: string | null };
  onCompleted: (response: unknown, errors: readonly { message: string }[] | null) => void;
  onError: (error: Error) => void;
}

const DEFAULT_TEXT = 'This device was locked by your IT provider.';

const spies = vi.hoisted(() => ({
  push: vi.fn<(href: string) => void>(),
  refetchMessage: vi.fn(() => Promise.resolve()),
  service: {
    getTenantPolicy: vi.fn(),
    getOrganizationPolicy: vi.fn(),
    setOrganizationMode: vi.fn(),
  },
}));
const lock = vi.hoisted(() => ({
  /** `enabled` of every render's read. */
  asked: [] as boolean[],
  read: { data: {}, isLoading: true } as { data: Record<string, unknown>; isLoading: boolean },
  commits: [] as Commit[],
}));
const admin = vi.hoisted(() => ({ gate: 'admin' as AdminGate }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: spies.push }) }));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
  commitMutation: (_environment: unknown, config: Commit) => lock.commits.push(config),
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: (_query: unknown, _variables: unknown, enabled: boolean) => {
    lock.asked.push(enabled);
    return { ...(enabled ? lock.read : { data: {}, isLoading: false }), refetch: spies.refetchMessage };
  },
}));
vi.mock('@/app/(app)/devices/services/remote-access-policy-api-service', () => ({
  remoteAccessPolicyApiService: spies.service,
}));
vi.mock('@/app/hooks/use-admin-gate', () => ({ useAdminGate: () => admin.gate }));

import {
  type CustomerDeviceGuardrailsHandle,
  CustomerDeviceGuardrailsSettings,
} from './customer-device-guardrails-settings';
import { CustomerDeviceGuardrailsTab } from './details-tabs/customer-device-guardrails-tab';

/** The server's answer about the customer's message: its own text, or null for the default. */
const messageIs = (message: string | null, organizationId = 'org-1') => {
  lock.read = {
    data: { organizationLockScreenMessage: { organizationId, message, effectiveMessage: message ?? DEFAULT_TEXT } },
    isLoading: false,
  };
};
const permissionIs = (mode: string | null) =>
  spies.service.getOrganizationPolicy.mockResolvedValue({ mode, effectiveMode: mode ?? 'NOTIFY_ONLY' });

const BOTH = { 'remote-access-approval': true, 'windows-mdm': true };

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  vi.clearAllMocks();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  useFeatureFlagsStore.getState().reset();
  lock.asked = [];
  lock.commits = [];
  lock.read = { data: {}, isLoading: true };
  admin.gate = 'admin';
  spies.service.getTenantPolicy.mockResolvedValue({ mode: 'NOTIFY_ONLY' });
  spies.service.setOrganizationMode.mockResolvedValue({ mode: null, effectiveMode: 'NOTIFY_ONLY' });
  permissionIs(null);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  window.__ENV = { NODE_ENV: 'test' };
});

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 10))));

async function render(panel: ReactNode) {
  act(() => root.render(<QueryClientProvider client={client}>{panel}</QueryClientProvider>));
  await settle();
}

const text = () => container.textContent ?? '';
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
const click = (label: string) => act(() => button(label)?.click());

describe('the details tab', () => {
  const open = (customerName: string | undefined = 'Northwind Logistics') =>
    render(<CustomerDeviceGuardrailsTab organizationId="org-1" customerName={customerName} />);

  it("shows the customer's own message beside the default permission, and leads to the edit page", async () => {
    answerFeatureFlags(BOTH);
    messageIs('Call Northwind IT: +1 555 0123');
    await open();

    expect(text()).toContain('Custom settings');
    expect(text()).toContain(
      'Northwind Logistics has its own lock screen message. Other device guardrails follow the defaults.',
    );
    expect(text()).toContain('Notify Only (default)Remote Access Permission');
    expect(text()).toContain('Call Northwind IT: +1 555 0123Lock Screen Message');

    click('Edit Guardrails');
    expect(spies.push).toHaveBeenCalledExactlyOnceWith(routes.customers.edit('org-1', { tab: 'device-guardrails' }));
  });

  it('names every value that is its own, and speaks of others only when there are any', async () => {
    answerFeatureFlags(BOTH);
    messageIs('Call us');
    permissionIs('DENY_ACCESS');
    await open();

    expect(text()).toContain('Northwind Logistics has its own remote access permission and lock screen message.');
    expect(text()).not.toContain('Other device guardrails');
    expect(text()).not.toContain('(default)');
  });

  it('says the customer follows the defaults when nothing is its own, and leads to them', async () => {
    answerFeatureFlags(BOTH);
    messageIs(null);
    await open();

    expect(text()).toContain('Using Default Settings');
    expect(text()).toContain(`${DEFAULT_TEXT} (default)Lock Screen Message`);

    click('Edit Default Guardrails');
    expect(spies.push).toHaveBeenCalledExactlyOnceWith(
      routes.settings.aiSettings({ tab: 'device-guardrails', edit: true }),
    );
  });

  it('with `remote-access-approval` alone: the permission, and the message is not asked for', async () => {
    answerFeatureFlags({ 'remote-access-approval': true });
    permissionIs('DENY_ACCESS');
    await open();

    expect(text()).toContain('Northwind Logistics has its own remote access permission.');
    expect(text()).not.toContain('Other device guardrails');
    expect(text()).not.toContain('Lock Screen Message');
    expect(lock.asked).not.toContain(true);
  });

  it('with `windows-mdm` alone: the message, and the permission is not asked for', async () => {
    answerFeatureFlags({ 'windows-mdm': true });
    messageIs(null);
    await open();

    expect(text()).toContain('Lock Screen Message');
    expect(text()).not.toContain('Remote Access Permission');
    expect(spies.service.getOrganizationPolicy).not.toHaveBeenCalled();
    // The defaults page holds the permission alone, so there is nothing to edit there.
    expect(button('Edit Default Guardrails')).toBeUndefined();
    expect(button('Edit Guardrails')).toBeDefined();
  });

  it('on a self-hosted tenant the message is not there, whatever its flag says', async () => {
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'oss-tenant' };
    answerFeatureFlags(BOTH);
    await open();

    expect(text()).toContain('Remote Access Permission');
    expect(text()).not.toContain('Lock Screen Message');
    expect(lock.asked).not.toContain(true);
  });

  it('while the message is read: its label is there, the permission is shown, the banner claims nothing yet', async () => {
    answerFeatureFlags(BOTH);
    await open();

    expect(text()).toContain('Lock Screen Message');
    expect(text()).toContain('Notify Only (default)');
    expect(container.querySelector('p [aria-hidden]')?.textContent).toBe('Using Default Settings');
    expect(text()).not.toContain("Couldn't load");
  });

  it.each([
    {
      name: 'a customer on the defaults',
      flags: BOTH,
      message: null,
      held: 'Edit Default Guardrails',
      label: 'Edit Default Guardrails',
      target: routes.settings.aiSettings({ tab: 'device-guardrails', edit: true }),
    },
    {
      name: 'a customer with its own message',
      flags: BOTH,
      message: 'Call us',
      held: 'Edit Default Guardrails',
      label: 'Edit Guardrails',
      target: routes.customers.edit('org-1', { tab: 'device-guardrails' }),
    },
    {
      name: '`windows-mdm` alone',
      flags: { 'windows-mdm': true },
      message: null,
      held: 'Edit Guardrails',
      label: 'Edit Guardrails',
      target: routes.customers.edit('org-1', { tab: 'device-guardrails' }),
    },
  ])('the edit button cannot be used before the values say where it leads: $name', async row => {
    answerFeatureFlags(row.flags);
    await open();

    const edit = button(row.held);
    expect(edit?.closest('[inert]')).not.toBeNull();
    // Held as a bar: a label that may still change is not shown.
    expect(edit?.querySelector('[aria-hidden]')?.textContent).toBe(row.held);

    messageIs(row.message);
    await open();
    expect(button(row.label)).toBe(edit);
    expect(edit?.closest('[inert]')).toBeNull();
    click(row.label);
    expect(spies.push).toHaveBeenCalledExactlyOnceWith(row.target);
  });

  it('a message that failed to load leaves the permission on screen, and Retry asks for the message alone', async () => {
    answerFeatureFlags(BOTH);
    lock.read = { data: {}, isLoading: false };
    await open();

    expect(text()).toContain("Couldn't load the lock screen message.");
    expect(text()).toContain('Notify Only (default)');
    expect(text()).not.toContain('Using Default Settings');

    spies.service.getOrganizationPolicy.mockClear();
    act(() =>
      [...container.querySelectorAll('button')].find(b => /retry|try again/i.test(b.textContent ?? ''))?.click(),
    );
    expect(spies.refetchMessage).toHaveBeenCalledTimes(1);
    expect(spies.service.getOrganizationPolicy).not.toHaveBeenCalled();
  });

  it('a permission that failed to load leaves the message on screen', async () => {
    answerFeatureFlags(BOTH);
    spies.service.getOrganizationPolicy.mockRejectedValue(new Error('502'));
    messageIs('Call us');
    await open();

    expect(text()).toContain("Couldn't load the remote access permission.");
    expect(text()).toContain('Call usLock Screen Message');
  });

  it("never shows another customer's message", async () => {
    answerFeatureFlags(BOTH);
    messageIs("Someone else's text", 'org-2');
    lock.read.isLoading = true;
    await open();

    expect(text()).not.toContain("Someone else's text");
  });
});

describe("the edit page's block", () => {
  const handle = createRef<CustomerDeviceGuardrailsHandle>();
  const open = () => render(<CustomerDeviceGuardrailsSettings ref={handle} organizationId="org-1" />);

  const field = () => container.querySelector('textarea');
  const trigger = () => container.querySelector<HTMLButtonElement>('[role="combobox"]');
  async function type(value: string) {
    const element = field();
    if (!element) throw new Error('No lock screen message field');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
  }
  async function choose(label: string) {
    const press = (element: Element | null | undefined, key: string) =>
      act(() => void element?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
    press(trigger(), 'Enter');
    await settle();
    press(
      [...document.querySelectorAll('[role="option"]')].find(option => option.textContent?.startsWith(label)),
      'Enter',
    );
    await settle();
  }
  /** Saves, answering every message mutation, and gives the error the page would show. */
  async function save(answer: (commit: Commit) => void = commit => commit.onCompleted({}, null)) {
    let error: string | null = null;
    await act(async () => {
      const saving = handle.current?.commit().catch((reason: Error) => {
        error = reason.message;
      });
      lock.commits.forEach(answer);
      await saving;
    });
    return error;
  }

  beforeEach(() => {
    answerFeatureFlags(BOTH);
    messageIs('Call us');
  });

  it("opens on the saved values, with the default permission named after the tenant's", async () => {
    await open();
    expect(trigger()?.textContent).toContain('Default (Notify Only)');
    expect(field()?.value).toBe('Call us');
    expect(text()).toContain('Leave it empty to use the default message.');
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
  });

  it('writes nothing when nothing was changed', async () => {
    await open();
    expect(await save()).toBeNull();
    expect(lock.commits).toHaveLength(0);
    expect(spies.service.setOrganizationMode).not.toHaveBeenCalled();
  });

  it('saves a changed message as it was typed, and the permission is left alone', async () => {
    await open();
    await type('Call Northwind IT\n+1 555 0123 🔒');
    await save();
    expect(lock.commits.map(commit => commit.variables)).toEqual([
      { organizationId: 'org-1', message: 'Call Northwind IT\n+1 555 0123 🔒' },
    ]);
    expect(spies.service.setOrganizationMode).not.toHaveBeenCalled();
  });

  it.each([
    ['an emptied field', ''],
    ['a field of spaces and line breaks', '  \n '],
  ])('returns to the default message from %s', async (_case, value) => {
    await open();
    await type(value);
    await save();
    expect(lock.commits.map(commit => commit.variables)).toEqual([{ organizationId: 'org-1', message: null }]);
  });

  it('saves a chosen permission, and Default as no mode of its own', async () => {
    await open();
    await choose('Deny Access');
    await save();
    expect(spies.service.setOrganizationMode).toHaveBeenLastCalledWith('org-1', 'DENY_ACCESS');
    expect(lock.commits).toHaveLength(0);
  });

  it('returns a customer with a mode of its own to the default', async () => {
    permissionIs('DENY_ACCESS');
    await open();
    expect(trigger()?.textContent).toContain('Deny Access');
    await choose('Default');
    await save();
    expect(spies.service.setOrganizationMode).toHaveBeenLastCalledWith('org-1', null);
  });

  it('refuses 241 characters under the field, and takes 240 emoji', async () => {
    await open();
    await type('a'.repeat(241));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Lock screen message must be at most 240 characters',
    );
    expect(field()?.getAttribute('aria-invalid')).toBe('true');
    await act(async () => expect(await handle.current?.validate()).toBe(false));

    await type('🔒'.repeat(240));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await act(async () => expect(await handle.current?.validate()).toBe(true));
  });

  const refusal = [{ message: 'The lock screen message changed' }];
  it.each<[string, (commit: Commit) => void]>([
    ['with no data', commit => commit.onError(Object.assign(new Error('wrapped'), { source: { errors: refusal } }))],
    ['beside the data', commit => commit.onCompleted({}, refusal)],
  ])('a message refused %s does not stop the permission, and the error says what failed and why', async (_, answer) => {
    await open();
    await choose('Deny Access');
    await type('New text');
    const error = await save(answer);
    expect(error).toBe('Lock Screen Message: The lock screen message changed');
    expect(spies.service.setOrganizationMode).toHaveBeenCalledTimes(1);
  });

  it('a message that was not read has no field, and Save does not write it', async () => {
    lock.read = { data: {}, isLoading: false };
    await open();
    expect(field()).toBeNull();
    expect(text()).toContain("Couldn't load the lock screen message.");
    expect(trigger()).not.toBeNull();
    await act(async () => expect(await handle.current?.validate()).toBe(true));
    await save();
    expect(lock.commits).toHaveLength(0);
  });

  it("keeps the user's text when the permission answers after it", async () => {
    let answer: (policy: unknown) => void = () => undefined;
    spies.service.getOrganizationPolicy.mockReturnValue(new Promise(resolve => (answer = resolve)));
    await open();
    await type('Typed early');
    await act(async () => answer({ mode: 'DENY_ACCESS', effectiveMode: 'DENY_ACCESS' }));
    await settle();
    expect(field()?.value).toBe('Typed early');
    expect(trigger()?.textContent).toContain('Deny Access');
  });

  it.each(['not-admin', 'loading'] as const)('locks the message for a user who is %s', async gate => {
    admin.gate = gate;
    await open();
    expect(field()?.disabled).toBe(true);
    expect(field()?.value).toBe('Call us');
  });

  it('draws each field with its own flag', async () => {
    answerFeatureFlags({ 'windows-mdm': true });
    await open();
    expect(field()).not.toBeNull();
    expect(trigger()).toBeNull();
    expect(spies.service.getTenantPolicy).not.toHaveBeenCalled();

    act(() => answerFeatureFlags({ 'remote-access-approval': true }));
    await settle();
    expect(field()).toBeNull();
    expect(trigger()).not.toBeNull();
  });
});
