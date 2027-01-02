import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import AuthOpenPage from './page';

const replace = vi.fn();
afterEach(() => {
  vi.restoreAllMocks();
  replace.mockReset();
  window.localStorage.clear();
});

async function visit(hostname: string, tenantDomain?: string) {
  if (tenantDomain)
    window.localStorage.setItem('auth:tenantInfo', JSON.stringify({ tenantName: 'Acme', tenantDomain }));
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, hostname, replace });
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<AuthOpenPage />));
  act(() => root.unmount());
  return replace.mock.calls[0]?.[0];
}

it('goes to the workspace found here before', async () => {
  expect(await visit('openframe.ai', 'acme.openframe.ai')).toBe('https://acme.openframe.ai/');
});

it('goes to sign-in when none is known', async () => {
  expect(await visit('openframe.ai')).toBe('/auth/');
});

it('never leaves for a host that is not a workspace of this environment', async () => {
  expect(await visit('openframe.ai', 'evil.example')).toBe('/auth/');
  replace.mockReset();
  expect(await visit('openframe.ai', 'acme.openframe.miami')).toBe('/auth/');
});
