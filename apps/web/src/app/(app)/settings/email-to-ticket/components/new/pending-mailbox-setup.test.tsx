'use no memo';

/**
 * The setup page after a second Generate (QA D13). A changed address makes another mailbox with another `?id=`: the
 * address, the forwarding address and the sign-in are the new mailbox's, the settings typed so far stay. Over the real
 * page and Relay store, and a network that never answers the new mailbox's read: what Generate answered is enough.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useWatch } from 'react-hook-form';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { MailboxDefaultsFields } from '../form/mailbox-defaults-fields';

const router = vi.hoisted(() => ({ replace: (url: string) => window.history.replaceState(null, '', url) }));
/** What mounted, in order: the parts that belong to one mailbox start fresh with each. */
const mounted = vi.hoisted(() => [] as string[]);

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const loaded = await Promise.all([
    import('@/__generated__/pendingMailboxSetupQuery.graphql'),
    import('@/__generated__/pendingMailboxForm_mailbox.graphql'),
    import('@/__generated__/pendingMailboxFormProviderMutation.graphql'),
    import('@/__generated__/pendingMailboxFormActivateMutation.graphql'),
    import('@/__generated__/useGenerateMailboxCreateMutation.graphql'),
    import('@/__generated__/forwardingCard_mailbox.graphql'),
    import('@/__generated__/repliesSection_mailbox.graphql'),
    import('@/__generated__/mailboxErrors_userError.graphql'),
  ]);
  const names = [
    'pendingMailboxSetupQuery',
    'pendingMailboxForm_mailbox',
    'pendingMailboxFormProviderMutation',
    'pendingMailboxFormActivateMutation',
    'useGenerateMailboxCreateMutation',
    'forwardingCard_mailbox',
    'repliesSection_mailbox',
    'mailboxErrors_userError',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]?.default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});
vi.mock('../details/disconnect-mailbox-dialog', () => ({ DisconnectMailboxDialog: () => null }));
vi.mock('../forwarding/forwarding-test', () => ({
  ForwardingTest: () => {
    useEffect(() => {
      mounted.push('forwarding test');
    }, []);
    return null;
  },
}));
vi.mock('../sign-in/send-as-sign-in-card', () => ({
  SendAsSignInCard: () => {
    useEffect(() => {
      mounted.push('sign-in');
    }, []);
    return null;
  },
}));
vi.mock('../form/mailbox-defaults-fields', () => ({
  MailboxDefaultsFields: ({ control, setValue }: Parameters<typeof MailboxDefaultsFields>[0]) => (
    <button onClick={() => setValue('defaultOrganizationId', 'customer-1')}>
      Customer: {useWatch({ control, name: 'defaultOrganizationId' }) ?? 'none'}
    </button>
  ),
}));

import NewMailboxPage from '../../new/page';

const PATH = '/settings/email-to-ticket/new';

const mailbox = (id: string, supportAddress: string) => ({
  __typename: 'Mailbox',
  id,
  setUpAt: null,
  supportAddress,
  provider: 'GOOGLE_WORKSPACE',
  inboundAddress: `${id}@inbound.test`,
  receivingState: 'NOT_RECEIVING',
  replyState: 'NOT_CONNECTED',
  sendAsSignIn: null,
  signedInAccount: null,
  lastTest: null,
});

/** How the server spells the address of the mailbox the second Generate makes. */
let storedAddress: string;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;
let environment: Environment;

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function show() {
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <NewMailboxPage />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const click = async (label: string) => {
  const element = button(label);
  expect(element, label).toBeTruthy();
  act(() => element?.click());
  await settle();
};
const input = (placeholder: string) =>
  container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`) as HTMLInputElement;
function type(element: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
/** Fills the settings, changes the address and generates again; the page is then at the new mailbox's `?id=`. */
async function fillAndGenerateAgain(address: string) {
  await show();
  await click('Customer: none');
  await click('Add Sender');
  type(input('name@example.com or example.com'), 'spam.test');
  type(input('Enter Mailbox Address'), address);
  expect(button('Save Mailbox')?.disabled).toBe(true);
  await click('Generate Forwarding Address');
  await show();
}

beforeEach(() => {
  useFeatureFlagsStore.getState().setFlags([{ name: 'email-to-ticket', enabled: true }]);
  window.history.replaceState(null, '', `${PATH}?id=mailbox-a`);
  storedAddress = 'help@acme.test';
  requests = [];
  mounted.length = 0;
  environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      switch (request.name) {
        case 'useGenerateMailboxCreateMutation':
          return { data: { createMailbox: { mailbox: mailbox('mailbox-b', storedAddress), userErrors: [] } } } as never;
        case 'pendingMailboxSetupQuery':
          if (variables.id === 'mailbox-a') return { data: { mailbox: mailbox('mailbox-a', 'support@acme.test') } };
      }
      return new Promise<never>(() => {});
    }),
    store: new Store(new RecordSource()),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe('a second Generate on the setup page', () => {
  it('keeps the settings typed so far, and Save sends them for the new mailbox', async () => {
    await fillAndGenerateAgain('Help@acme.test');

    expect(window.location.search).toBe('?id=mailbox-b');
    expect(container.textContent).toContain('mailbox-b@inbound.test');
    expect(button('Customer: customer-1')).toBeTruthy();
    expect(input('name@example.com or example.com').value).toBe('spam.test');

    await click('Save Mailbox');

    expect(requests.at(-1)).toEqual({
      name: 'pendingMailboxFormActivateMutation',
      variables: {
        input: {
          mailboxId: 'mailbox-b',
          defaultOrganizationId: 'customer-1',
          defaultStatusId: null,
          defaultAssigneeId: null,
          blockList: ['spam.test'],
        },
      },
    });
  });

  it("starts the new mailbox's forwarding test and sign-in afresh", async () => {
    await fillAndGenerateAgain('help@acme.test');

    expect(mounted).toEqual(['forwarding test', 'sign-in', 'forwarding test', 'sign-in']);
  });

  it("takes the server's spelling of the address, so Save is not left locked", async () => {
    storedAddress = 'help@xn--exmple-cua.test';

    await fillAndGenerateAgain('help@exämple.test');

    expect(input('Enter Mailbox Address').value).toBe('help@xn--exmple-cua.test');
    expect(button('Save Mailbox')?.disabled).toBe(false);
    expect(button('Generate Forwarding Address')).toBeUndefined();
  });
});
