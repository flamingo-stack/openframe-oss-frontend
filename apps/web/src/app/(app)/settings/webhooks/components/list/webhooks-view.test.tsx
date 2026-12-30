/** The Webhooks page while its list loads, and where the focus goes when a dialog closes. */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const access = vi.hoisted(() => ({ current: { view: 'allowed', manage: true, requires: { met: true, reason: '' } } }));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useRelayEnvironment: () => ({}),
  useMutation: () => [vi.fn(), false],
  // The list never answers: the page stays in its loading form.
  useLazyLoadQuery: () => {
    throw new Promise(() => undefined);
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/webhooks',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('../../hooks/use-webhooks-access', () => ({ useWebhooksAccess: () => access.current }));
vi.mock('../../../components/api-access-tabs', () => ({ ApiAccessTabs: () => null }));
vi.mock('@/app/components/shared/row-menu-pending', () => ({
  renderRowMenuPending: () => <i data-testid="row-menu" />,
}));

import { WebhooksView } from './webhooks-view';

beforeEach(() => {
  stubLayoutApis();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  answerFeatureFlags({ 'webhooks-settings': true });
});
afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

describe('the loading list', () => {
  it.each([
    ['has the row menus for a person who may change webhooks', 'allowed', true, true],
    ['has them while the access is not known', 'loading', false, true],
    ['has none for a person who may only look, as the list then', 'allowed', false, false],
  ])('%s', (_name, view, manage, menus) => {
    Object.assign(access.current, { view, manage });
    const { container } = mount(<WebhooksView />);
    expect(container.querySelector('[data-testid="row-menu"]') !== null).toBe(menus);
  });
});

it('gives the focus back to Add Webhook when its dialog closes', async () => {
  Object.assign(access.current, { view: 'allowed', manage: true });
  const { container } = mount(<WebhooksView />);
  document.body.append(container);
  const add = [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Add Webhook');
  act(() => {
    add?.focus();
    add?.click();
  });
  expect(document.querySelector('input[type="url"]')).not.toBeNull();
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 400));
  });
  expect(document.querySelector('input[type="url"]')).toBeNull();
  expect(document.activeElement).toBe(add);
});
