import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fetchLoadedRulesSummary } from '../api/memory-loaded-rules-api';
import { LoadedRulesBanner } from './loaded-rules-banner';

vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('../api/memory-loaded-rules-api', () => ({ fetchLoadedRulesSummary: vi.fn() }));
vi.mock(import('@flamingo-stack/openframe-frontend-core/components/ui'), async importOriginal => ({
  ...(await importOriginal()),
  ProgressBar: ({ progress, height, mobileHeight }: { progress: number; height?: number; mobileHeight?: number }) => (
    <div data-progress={progress} data-height={height} data-mobile-height={mobileHeight} />
  ),
}));

it('shows Workspace and Customer counts within budget while keeping the same budget bar', async () => {
  vi.mocked(fetchLoadedRulesSummary).mockResolvedValue({
    workspaceRuleCount: 3,
    customerRuleCount: 2,
    estimatedTokens: 180,
    maxTokens: 2000,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    client.clear();
  });

  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LoadedRulesBanner organization={{ id: 'northwind', name: 'Northwind' }} />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => {
    expect(container.textContent).toContain('3 workspace rules + 2 Northwind rules within budget');
    expect(container.textContent).toContain('~180 of 2,000 tokens');
  });
  expect(container.querySelector('[data-progress="9"][data-height="6"][data-mobile-height="6"]')).not.toBeNull();
});
