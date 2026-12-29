/**
 * "Edit Default …" on a customer's AI and device guardrails tabs (CU-17tkuw6b742), over the real gates: the defaults
 * are every customer's, so a person limited to some of them reads the reason instead of being led to a form whose save
 * is refused. The customer's own values stay theirs to edit. With every customer, or the flags off, nothing changes.
 */

import { act, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const push = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

// What the tabs draw below the banner has tests of its own.
vi.mock('@/app/(app)/settings/ai-settings/components/guardrails/guardrails-policy-groups', () => ({
  GuardrailsPolicyGroups: () => null,
}));
vi.mock('@/app/(app)/settings/ai-settings/components/guardrails/guardrails-preset-card', () => ({
  GuardrailsPresetCard: () => null,
}));
vi.mock('@/app/(app)/settings/ai-settings/components/guardrails/use-guardrails-policies', () => ({
  useGuardrailsTemplates: () => ({ templates: [], activeTemplateId: null, isLoading: false }),
}));
vi.mock('@/app/(app)/settings/ai-settings/components/guardrails/use-organization-guardrails', () => ({
  useOrganizationGuardrails: () => ({
    guardrails: { inheritDefault: true, rules: [], overrides: [], sourceTemplate: null },
    isLoading: false,
    error: null,
    refetch: () => undefined,
  }),
}));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-overview', () => ({ AiSettingsOverview: () => null }));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-client-view', () => ({
  useClientView: () => ({ view: null, isLoading: false }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-hub-default-quick-actions', () => ({
  useHubDefaultQuickActions: () => ({ actions: [], loading: false }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-organization-ai-config', () => ({
  useOrganizationClientAiConfig: () => ({ config: null, isLoading: false, error: null, refetch: () => undefined }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-supported-models', () => ({
  useSupportedModels: () => ({ modelsByProvider: {} }),
  getProviderModelLabel: () => '',
}));

import { aiSettingsHref } from '@/lib/ai-settings-href';
import { routes } from '@/lib/routes';
import { CustomerCustomAiAssistantTab } from './customer-custom-ai-assistant-tab';
import { CustomerGuardrailsTab } from './customer-guardrails-tab';
import { GuardrailsBanner } from './device-guardrails-banner';

const banner = (own: string[]) => (
  <GuardrailsBanner organizationId="own" customerName="Acme" loading={false} own={own} showsMessage={false} total={1} />
);

const LINKS: { label: string; page: ReactElement; href: string }[] = [
  {
    label: 'Edit Default Configuration',
    page: <CustomerCustomAiAssistantTab organizationId="own" />,
    href: aiSettingsHref({ tab: 'customer', edit: true }),
  },
  {
    label: 'Edit Default Guardrails',
    page: <CustomerGuardrailsTab organizationId="own" />,
    href: aiSettingsHref({ tab: 'guardrails', edit: true }),
  },
  {
    label: 'Edit Default Guardrails',
    page: banner([]),
    href: aiSettingsHref({ tab: 'device-guardrails', edit: true }),
  },
];

const button = (label: string) => {
  const found = [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
  if (!found) throw new Error(`no button "${label}"`);
  return found;
};
/** The reason as the keyboard reads it. */
function reasonOf(label: string) {
  const box = button(label).closest<HTMLElement>('span[tabindex="0"]');
  act(() => box?.focus());
  return document.getElementById(box?.getAttribute('aria-describedby') ?? '')?.textContent;
}

beforeEach(() => {
  push.mockReset();
  person.me = limitedTo('own');
  answerFeatureFlags({ roles: true, 'roles-customer-scope': true });
});
afterEach(unmountAll);

describe.each(LINKS)('$label, to $href', ({ label, page, href }) => {
  it('limited: disabled, with the reason', () => {
    mount(page);
    expect(button(label).disabled).toBe(true);
    expect(reasonOf(label)).toBe('Needs access to every customer');
    act(() => button(label).click());
    expect(push).not.toHaveBeenCalled();
  });

  it("limited and without Settings Manage: the role's reason", () => {
    person.me = { ...limitedTo('own'), permissions: everythingBut('SETTINGS_MANAGE').permissions };
    mount(page);
    expect(reasonOf(label)).toBe('Needs Manage on Settings');
  });

  it.each([
    ['with every customer', () => void (person.me = everythingBut())],
    ['limited, the customer scope off', () => answerFeatureFlags({ roles: true, 'roles-customer-scope': false })],
    ['limited, roles off', () => answerFeatureFlags({ roles: false, 'roles-customer-scope': true })],
  ])('%s: leads there', (_name, change) => {
    change();
    mount(page);
    act(() => button(label).click());
    expect(push).toHaveBeenCalledExactlyOnceWith(href);
  });
});

it("a limited person still edits their customer's own device guardrails", () => {
  mount(banner(['remote access permission']));
  act(() => button('Edit Guardrails').click());
  expect(push).toHaveBeenCalledExactlyOnceWith(routes.customers.edit('own', { tab: 'device-guardrails' }));
});
