/**
 * The Webhooks page's dialogs over a real Relay store and a network answered by hand: a new secret reaches the dialog
 * that shows it and stays nowhere in the store, and a dialog waiting for its save cannot be closed from under it.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const loaded = await Promise.all([
    import('@/__generated__/useWebhookFormCreateMutation.graphql'),
    import('@/__generated__/useWebhookFormUpdateMutation.graphql'),
    import('@/__generated__/regenerateSecretModalMutation.graphql'),
    import('@/__generated__/disableWebhookDialogMutation.graphql'),
    import('@/__generated__/deleteWebhookDialogMutation.graphql'),
    import('@/__generated__/useSigningSecretQuery.graphql'),
  ]);
  const names = [
    'useWebhookFormCreateMutation',
    'useWebhookFormUpdateMutation',
    'regenerateSecretModalMutation',
    'disableWebhookDialogMutation',
    'deleteWebhookDialogMutation',
    'useSigningSecretQuery',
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

import type { WebhookDialog } from '../../utils/webhook-dialog';
import type { WebhookRow } from '../../utils/webhook-row';
import { WebhookDialogs } from './webhook-dialogs';

const SECRET = 'whsec_new';
const webhook: WebhookRow = {
  id: 'w1',
  url: 'https://hooks.test/a',
  name: 'Hooks',
  eventTypes: ['*'],
  state: 'active',
  gone: false,
  disabledAt: null,
  failingSince: null,
  lastDelivery: null,
  previousSecretExpiresAt: null,
};
const endpoint = {
  __typename: 'WebhookEndpoint',
  id: 'w1',
  url: webhook.url,
  description: webhook.name,
  eventTypes: ['*'],
  status: 'ENABLED',
  disabledReason: null,
  disabledAt: null,
  failingSince: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  previousSecretExpiresAt: null,
};
const delivery = { enabled: true, timeoutSeconds: 10, autoDisableAfterSeconds: undefined };

let root: Root;
let environment: Environment;
/** Answers the request that waits. */
let answer: (data: object) => void;
const onOpen = vi.fn<(dialog: WebhookDialog) => void>();
const onClose = vi.fn();

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function show(dialog: WebhookDialog) {
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <WebhookDialogs dialog={dialog} onOpen={onOpen} onClose={onClose} />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}
/** The footer's button: a title may say the same. */
async function press(label: string) {
  const found = [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
  if (!found) throw new Error(`No button ${label}`);
  act(() => found.click());
  await settle();
}
async function reply(data: object) {
  answer(data);
  await settle();
}
const pressEscape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
const stored = () => JSON.stringify(environment.getStore().getSource().toJSON());

beforeEach(() => {
  // The radio buttons measure themselves.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  onOpen.mockClear();
  onClose.mockClear();
  environment = new Environment({
    store: new Store(new RecordSource()),
    network: Network.create(
      () =>
        new Promise(resolve => {
          answer = data => resolve({ data } as never);
        }),
    ),
  });
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('a signing secret', () => {
  it('of a new webhook goes to its dialog and leaves the store', async () => {
    await show({ kind: 'add' });
    const url = document.querySelector<HTMLInputElement>('input[type="url"]');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(url, webhook.url);
      url?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press('Add Webhook');
    await reply({
      createWebhookEndpoint: {
        __typename: 'CreateWebhookEndpointPayload',
        endpoint,
        signingSecret: SECRET,
        userErrors: [],
      },
    });
    expect(onOpen).toHaveBeenCalledWith({ kind: 'issued', issued: expect.objectContaining({ secret: SECRET }) });
    expect(stored()).toContain(webhook.url);
    expect(stored()).not.toContain(SECRET);
  });

  it('after a regeneration goes to its dialog and leaves the store', async () => {
    await show({ kind: 'regenerate', webhook });
    await press('Regenerate Secret');
    await reply({
      rotateWebhookEndpointSecret: {
        __typename: 'RotateWebhookEndpointSecretPayload',
        signingSecret: SECRET,
        previousSecretExpiresAt: '2026-12-24T10:00:00Z',
        userErrors: [],
      },
    });
    expect(onOpen).toHaveBeenCalledWith({ kind: 'issued', issued: expect.objectContaining({ secret: SECRET }) });
    expect(stored()).toContain('2026-12-24T10:00:00Z');
    expect(stored()).not.toContain(SECRET);
  });

  it('read from the row menu is shown and leaves the store', async () => {
    await show({ kind: 'secret', webhook });
    await reply({ webhookEndpointSecret: SECRET });
    expect(document.querySelector('code')?.textContent).toBe(SECRET);
    expect(stored()).not.toContain(SECRET);
  });
});

describe('Escape', () => {
  it.each<[string, WebhookDialog]>([
    ['Save Webhook', { kind: 'edit', webhook, delivery }],
    ['Regenerate Secret', { kind: 'regenerate', webhook }],
    ['Disable Webhook', { kind: 'disable', webhook }],
    ['Delete Webhook', { kind: 'delete', webhook }],
  ])('closes the dialog of %s, but not while its request runs', async (label, dialog) => {
    await show(dialog);
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
    await press(label);
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
