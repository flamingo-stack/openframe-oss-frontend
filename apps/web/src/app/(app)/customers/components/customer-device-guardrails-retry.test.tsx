/**
 * Save Customer pressed again after half of the device guardrails failed: the page stays open on what was typed, the
 * next Save sends what the server does not hold yet and nothing it does, and only then reports success and leaves.
 * Over the real Save chain, the real block and a real Relay store, since what counts as saved is read from there.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

type Mode = string | null;

/** What the server holds, which half it refuses, and what it was asked to write. */
const server = vi.hoisted(() => ({
  message: null as string | null,
  mode: null as string | null,
  refuses: null as 'message' | 'permission' | null,
  written: [] as [name: string, value: string | null][],
}));
const relay = vi.hoisted(() => ({ environment: null as unknown }));
const spies = vi.hoisted(() => ({
  toast: vi.fn<(options: { title: string; description?: string }) => void>(),
  safeBack: vi.fn<() => void>(),
}));

vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/lib/relay', () => ({ getRelayEnvironment: () => relay.environment }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: spies.toast, dismiss: vi.fn() }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ safeBackOrReplace: spies.safeBack }));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/lib/api-client', async importOriginal => ({
  ...(await importOriginal<object>()),
  apiClient: {
    post: () =>
      Promise.resolve({
        ok: true,
        data: { data: { organizationByOrganizationId: { id: 'org-1', organizationId: 'org-1', name: 'Northwind' } } },
      }),
    put: () => Promise.resolve({ ok: true, data: {} }),
  },
}));
vi.mock('@/app/(app)/devices/services/remote-access-policy-api-service', () => {
  const policy = () => ({ mode: server.mode, effectiveMode: server.mode ?? 'NOTIFY_ONLY' });
  return {
    remoteAccessPolicyApiService: {
      getTenantPolicy: async () => ({ mode: 'NOTIFY_ONLY' }),
      getOrganizationPolicy: async () => policy(),
      setOrganizationMode: async (_organizationId: string, mode: Mode) => {
        server.written.push(['permission', mode]);
        if (server.refuses === 'permission') throw new Error('Policy service is down');
        server.mode = mode;
        return policy();
      },
    },
  };
});

import { useCustomerForm } from '../hooks/use-customer-form';
import { CustomerDeviceGuardrailsSettings } from './customer-device-guardrails-settings';

const DEFAULT_TEXT = 'This device was locked by your IT provider.';

const network = Network.create(async (operation, variables): Promise<GraphQLResponse> => {
  const isSave = operation.operationKind === 'mutation';
  if (isSave) {
    server.written.push(['message', variables.message]);
    if (server.refuses === 'message') {
      // Relay's typing leaves out the null data a refused non-null field comes with.
      return { data: null, errors: [{ message: 'Lock service is down' }] } as unknown as GraphQLResponse;
    }
    server.message = variables.message;
  }
  const { message } = server;
  const answer = { organizationId: variables.organizationId, message, effectiveMessage: message ?? DEFAULT_TEXT };
  return { data: { [isSave ? 'setOrganizationLockScreenMessage' : 'organizationLockScreenMessage']: answer } };
});

function EditPage() {
  const {
    handleSave,
    refs: { deviceGuardrailsRef },
  } = useCustomerForm({ organizationId: 'org-1', flushPendingLogo: async () => undefined });
  return (
    <>
      <button type="button" onClick={handleSave}>
        Save Customer
      </button>
      <CustomerDeviceGuardrailsSettings ref={deviceGuardrailsRef} organizationId="org-1" />
    </>
  );
}

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 30))));

beforeEach(async () => {
  vi.clearAllMocks();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
  Object.assign(server, { message: 'Call us', mode: null, refuses: null, written: [] });
  answerFeatureFlags({ 'remote-access-approval': true, 'windows-mdm': true });
  const environment = new Environment({ network, store: new Store(new RecordSource()) });
  relay.environment = environment;
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <QueryClientProvider client={client}>
          <EditPage />
        </QueryClientProvider>
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  useFeatureFlagsStore.getState().reset();
  window.__ENV = { NODE_ENV: 'test' };
});

const field = () => container.querySelector('textarea');
const permission = () => container.querySelector('[role="combobox"]')?.textContent;
const titles = () => spies.toast.mock.calls.map(([options]) => options.title);

async function type(value: string) {
  const element = field();
  if (!element) throw new Error('No lock screen message field');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}
async function denyAccess() {
  const press = (element: Element | null | undefined) =>
    act(() => void element?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  press(container.querySelector('[role="combobox"]'));
  await settle();
  press([...document.querySelectorAll('[role="option"]')].find(option => option.textContent?.startsWith('Deny')));
  await settle();
}
/** Presses Save Customer and gives what that press asked the server to write, by name: the two go out together. */
async function save() {
  server.written = [];
  act(() => container.querySelector('button')?.click());
  await settle();
  return server.written.toSorted(([a], [b]) => a.localeCompare(b));
}

describe('Save Customer after half of the device guardrails failed', () => {
  it('the message failed: it stays as typed, and the next Save sends it alone', async () => {
    await denyAccess();
    await type('Call Northwind IT');
    server.refuses = 'message';
    expect(await save()).toEqual([
      ['message', 'Call Northwind IT'],
      ['permission', 'DENY_ACCESS'],
    ]);

    expect(titles()).toEqual(['Customer saved, device guardrails not updated']);
    expect(spies.toast.mock.calls[0][0].description).toBe('Lock Screen Message: Lock service is down');
    expect(spies.safeBack).not.toHaveBeenCalled();
    expect(field()?.value).toBe('Call Northwind IT');
    expect(permission()).toContain('Deny Access');

    server.refuses = null;
    expect(await save()).toEqual([['message', 'Call Northwind IT']]);
    expect(titles().at(-1)).toBe('Customer updated');
    expect(spies.safeBack).toHaveBeenCalledTimes(1);
    expect(server).toMatchObject({ message: 'Call Northwind IT', mode: 'DENY_ACCESS' });
  });

  it('the permission failed: it stays as chosen, and the next Save sends it alone', async () => {
    await denyAccess();
    await type('Call Northwind IT');
    server.refuses = 'permission';
    await save();

    expect(titles()).toEqual(['Customer saved, device guardrails not updated']);
    expect(spies.safeBack).not.toHaveBeenCalled();
    expect(field()?.value).toBe('Call Northwind IT');
    expect(permission()).toContain('Deny Access');

    server.refuses = null;
    expect(await save()).toEqual([['permission', 'DENY_ACCESS']]);
    expect(titles().at(-1)).toBe('Customer updated');
    expect(spies.safeBack).toHaveBeenCalledTimes(1);
    expect(server).toMatchObject({ message: 'Call Northwind IT', mode: 'DENY_ACCESS' });
  });

  it('the old message typed back after its new one was saved is a change again', async () => {
    await denyAccess();
    await type('Call Northwind IT');
    server.refuses = 'permission';
    await save();

    server.refuses = null;
    await type('Call us');
    expect(await save()).toEqual([
      ['message', 'Call us'],
      ['permission', 'DENY_ACCESS'],
    ]);
    expect(server.message).toBe('Call us');
  });
});
