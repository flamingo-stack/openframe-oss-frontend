/**
 * A customer's AI-Assistant configuration (RBAC, CU-17tkuw6b73x): its overrides are Settings, which the backend checks
 * on Settings Manage. Without it the block is drawn disabled and "Save Customer" leaves it as it is (no refused write,
 * no "AI configuration not updated" warning); with it, a save writes the customer's overrides as before.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { CustomerAiConfiguration, type CustomerAiConfigurationHandle } from './customer-ai-configuration';

const spies = vi.hoisted(() => ({
  updateView: vi.fn(async () => ({ id: 'view-1' })),
  updateAiConfig: vi.fn(async () => undefined),
  commitAvatar: vi.fn(async () => undefined),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
// Modules on the import path carry Relay `graphql` tags, which need the Relay transform vitest has not; none runs here.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }),
}));

// The customer already has its own configuration: the block seeds to custom mode, where "Save Customer" writes.
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-client-view', () => ({
  clientViewQueryKeys: { detail: (id: string | null) => ['client-view', id] },
  useClientView: (organizationId: string | null) => ({
    view: { id: organizationId ? 'view-1' : 'default', assistantName: 'Fae', accentColor: '#00ff00' },
    isLoading: false,
  }),
  useUpdateClientView: () => ({ update: spies.updateView }),
  useResetClientView: () => ({ reset: vi.fn(), isPending: false }),
  withClientViewCreateFields: (input: unknown) => input,
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-organization-ai-config', () => ({
  useOrganizationClientAiConfig: () => ({
    config: { inheritDefault: false, quickActionsIsDefault: true },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  useUpdateOrganizationClientAiConfig: () => ({ update: spies.updateAiConfig }),
  useResetOrganizationClientAiConfig: () => ({ reset: vi.fn(), isPending: false }),
  useResetOrganizationClientAiQuickActions: () => ({ resetQuickActions: vi.fn() }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-supported-models', () => ({
  useSupportedModels: () => ({ modelsByProvider: {} }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-hub-default-quick-actions', () => ({
  useHubDefaultQuickActions: () => ({ actions: [] }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-agent-ai-config', () => ({
  useClientAiConfig: () => ({ config: null }),
}));
vi.mock('./use-customer-ai-configuration-form', async () => {
  const { useForm } = await import('react-hook-form');
  return {
    useCustomerAiConfigurationForm: () => ({
      form: useForm({ defaultValues: { assistantName: 'Fae', accentColor: '#00ff00', quickActionsIsDefault: true } }),
      avatarUrl: undefined,
      handleAvatarChange: vi.fn(),
      handleAvatarRemove: vi.fn(),
      commitAvatar: spies.commitAvatar,
    }),
  };
});
// The settings' shared editors draw nothing here: the block's own gate is what these tests are about.
vi.mock('@/app/(app)/settings/ai-settings/components/ai-config-fields', () => ({
  AiAnswerStyleFields: () => null,
  AiProviderModelFields: () => null,
}));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-quick-actions', () => ({
  AiSettingsQuickActions: () => null,
  ASSISTANT_QUICK_ACTIONS_CONFIG: { agentSlug: 'client' },
}));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-quick-actions-editor', () => ({
  AiSettingsQuickActionsEditor: () => null,
}));
vi.mock('@/app/(app)/settings/ai-settings/components/previews/ai-settings-previews', () => ({
  AiSettingsPreviews: () => null,
}));

afterEach(() => {
  unmountAll();
  vi.clearAllMocks();
});

function render(requires: { met: boolean; reason: string }) {
  const ref = createRef<CustomerAiConfigurationHandle>();
  const { container } = mount(
    <QueryClientProvider client={new QueryClient()}>
      <CustomerAiConfiguration ref={ref} organizationId="org-1" requires={requires} />
    </QueryClientProvider>,
  );
  return { container, handle: () => ref.current as CustomerAiConfigurationHandle };
}

describe('CustomerAiConfiguration', () => {
  it('without Settings Manage: the fields are disabled and a save writes nothing', async () => {
    const { container, handle } = render({ met: false, reason: 'Needs Manage on Settings' });
    expect(container.querySelector('fieldset')?.disabled).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('button[role="checkbox"]')?.disabled).toBe(true);

    await act(async () => {
      expect(await handle().validate()).toBe(true);
      await handle().commit();
    });
    expect(spies.updateView).not.toHaveBeenCalled();
    expect(spies.updateAiConfig).not.toHaveBeenCalled();
  });

  it('with it: the fields are live and a save writes the customer’s overrides', async () => {
    const { container, handle } = render({ met: true, reason: 'Needs Manage on Settings' });
    expect(container.querySelector('fieldset')?.disabled).toBe(false);

    await act(async () => {
      await handle().commit();
    });
    expect(spies.updateView).toHaveBeenCalledTimes(1);
    expect(spies.updateAiConfig).toHaveBeenCalledTimes(1);
  });
});
