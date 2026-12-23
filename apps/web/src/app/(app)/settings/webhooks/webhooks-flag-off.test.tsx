/**
 * Webhooks run behind `webhooks-settings`, and an environment with the flag off may run a backend without the webhook
 * API: one operation sent there answers a validation error. So with the flag off (or not answered yet) nothing is
 * asked for, the pages are a 404, and API Keys has no tabs. Delete it with the flag.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const relay = vi.hoisted(() => ({ asked: vi.fn() }));
const access = vi.hoisted(() => ({ settings: 'allowed', apiKeys: 'allowed' }));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useRelayEnvironment: () => ({}),
  useMutation: () => [vi.fn(), false],
  fetchQuery: relay.asked,
  // Suspends: what the page asks for is all this test reads.
  useLazyLoadQuery: (...args: unknown[]) => {
    relay.asked(...args);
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
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionOrAdminGate: () => access.settings,
  usePermissionGate: () => access.apiKeys,
}));

import { ApiAccessTabs } from '../components/api-access-tabs';
import { DeliverySettingsView } from './components/delivery-settings/delivery-settings-view';
import { WebhooksView } from './components/list/webhooks-view';

class Caught extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };
  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
const text = (page: ReactNode) => mount(<Caught>{page}</Caught>).container.textContent ?? '';

beforeEach(() => {
  stubLayoutApis();
  access.settings = 'allowed';
  access.apiKeys = 'allowed';
  relay.asked.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  unmountAll();
  vi.restoreAllMocks();
});

const PAGES: [string, () => ReactNode][] = [
  ['the list', () => <WebhooksView />],
  ['the delivery settings', () => <DeliverySettingsView />],
];

describe.each(PAGES)('webhooks-settings, %s', (_name, page) => {
  it('off: a 404, nothing asked for', () => {
    answerFeatureFlags({ 'webhooks-settings': false });
    expect(text(page())).toBe('NOT_FOUND');
    expect(relay.asked).not.toHaveBeenCalled();
  });

  it('not answered: the page is drawn and nothing is asked for', () => {
    answerTableFlag('loading');
    const drawn = text(page());
    expect(drawn).not.toBe('NOT_FOUND');
    // Whether delivery is on is not known yet.
    expect(drawn).not.toContain('Events are sent');
    expect(relay.asked).not.toHaveBeenCalled();
  });

  it('on, for a person without access: says so and asks for nothing', () => {
    answerFeatureFlags({ 'webhooks-settings': true });
    access.settings = 'denied';
    expect(text(page())).toContain("You don't have access to webhooks");
    expect(relay.asked).not.toHaveBeenCalled();
  });

  it('on: the page reads', () => {
    answerFeatureFlags({ 'webhooks-settings': true });
    text(page());
    expect(relay.asked).toHaveBeenCalled();
  });
});

describe('the API Keys and Webhooks tabs', () => {
  it('are there only with the flag on, for a person who may see both pages', () => {
    answerFeatureFlags({ 'webhooks-settings': false });
    expect(text(<ApiAccessTabs activeTab="api-keys" />)).toBe('');
    answerFeatureFlags({ 'webhooks-settings': true });
    expect(text(<ApiAccessTabs activeTab="api-keys" />)).toContain('Webhooks');
    access.settings = 'denied';
    expect(text(<ApiAccessTabs activeTab="api-keys" />)).toBe('');
    access.settings = 'allowed';
    access.apiKeys = 'denied';
    expect(text(<ApiAccessTabs activeTab="webhooks" />)).toBe('');
  });
});

describe('the webhook operations', () => {
  it('are all sent from this folder, which the flag guards', () => {
    const src = join(import.meta.dirname, '..', '..', '..', '..');
    const generated = join(src, '__generated__');
    const operations = readdirSync(generated)
      .filter(file =>
        /"text": "(?:query|mutation)[^\n]*\b\w*[wW]ebhook/.test(readFileSync(join(generated, file), 'utf8')),
      )
      .map(file => file.replace('.graphql.ts', ''));
    const here = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.tsx?$/.test(file))
      .map(file => readFileSync(join(import.meta.dirname, file), 'utf8'))
      .join('\n');
    expect(operations.length).toBeGreaterThan(8);
    expect(operations.filter(name => !new RegExp(`(?:query|mutation) ${name}\\b`).test(here))).toEqual([]);
  });
});
