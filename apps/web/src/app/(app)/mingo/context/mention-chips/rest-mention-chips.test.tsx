/**
 * A policy or query chip reads Fleet, which only the Owner and Admins pass until 17tkuw6b737: for any other role it is
 * drawn from what the message carries, with no read and no link; a role Fleet lets through still resolves the name.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RestMentionChip } from './rest-mention-chips';

const fleet = vi.hoisted(() => ({ getPolicy: vi.fn(), getQuery: vi.fn() }));
const role = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));

vi.mock('@/lib/fleet-api-client', () => ({ fleetApiClient: fleet }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: vi.fn() } }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => role.gate }));

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

// The lib reads the breakpoint for per-width line counts; jsdom has no matchMedia.
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

const render = async (marker: string) => {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RestMentionChip marker={marker} id="7" fallbackLabel="Disk encryption on" />
      </QueryClientProvider>,
    );
  });
};

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  role.gate = 'allowed';
  fleet.getPolicy.mockReset();
  fleet.getPolicy.mockResolvedValue({ ok: true, data: { policy: { name: 'FileVault enabled' } } });
  fleet.getQuery.mockReset();
  client = new QueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

describe('RestMentionChip for Fleet records', () => {
  it.each(['policy', 'query'])(
    'draws a %s from the message, with no read and no link, for a refused role',
    async marker => {
      role.gate = 'denied';

      await render(marker);

      expect(fleet.getPolicy).not.toHaveBeenCalled();
      expect(fleet.getQuery).not.toHaveBeenCalled();
      expect(container.textContent).toContain('Disk encryption on');
      expect(container.querySelector('a')).toBeNull();
    },
  );

  it('resolves the name from Fleet for a role it lets through', async () => {
    await render('policy');

    expect(fleet.getPolicy).toHaveBeenCalledWith(7);
    expect(container.textContent).toContain('FileVault enabled');
  });
});
