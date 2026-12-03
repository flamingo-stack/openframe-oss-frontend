import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { IncidentProfileAction } from './incident-profile-action';

vi.mock('react-relay', async importOriginal => {
  const { default: query } = await import('@/__generated__/incidentProfileActionQuery.graphql');
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => query };
});

it('keeps the incident header usable while the MDM read is gated, fails, and retries', async () => {
  const setFlag = (enabled: boolean) =>
    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled }]);
  const fetchProfile = vi
    .fn()
    .mockRejectedValueOnce(new Error('Profile lookup unavailable'))
    .mockResolvedValueOnce({ data: { insight: { id: 'incident-1', mdmProfileId: 'profile-2' } } });
  const environment = new Environment({ network: Network.create(fetchProfile), store: new Store(new RecordSource()) });
  const container = document.createElement('div');
  const root = createRoot(container);
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  try {
    await act(async () =>
      root.render(
        <RelayEnvironmentProvider environment={environment}>
          <IncidentProfileAction incidentId="incident-1">
            {action => (
              <header>
                Incident Details
                {action?.href ? (
                  <a href={action.href}>{action.label}</a>
                ) : (
                  action && (
                    <button type="button" onClick={action.onClick}>
                      {action.label}
                    </button>
                  )
                )}
              </header>
            )}
          </IncidentProfileAction>
        </RelayEnvironmentProvider>,
      ),
    );
    expect(container.textContent).toBe('Incident Details');
    await act(async () => setFlag(false));
    expect(fetchProfile).not.toHaveBeenCalled();

    await act(async () => setFlag(true));
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Incident Details');
    expect(container.querySelector('button')?.textContent).toBe('Retry Profile Link');

    await act(async () => container.querySelector('button')?.click());
    expect(fetchProfile).toHaveBeenCalledTimes(2);
    expect(container.querySelector('a')?.getAttribute('href')).toBe(routes.monitoring.profile('profile-2'));
  } finally {
    act(() => root.unmount());
    useFeatureFlagsStore.getState().reset();
    log.mockRestore();
  }
});
