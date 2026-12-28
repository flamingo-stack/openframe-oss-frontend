/**
 * The person's title marks: Deprovisioned and Not a person can show together, and React keys each one, so the page
 * logs no "unique key" error (seen live on a person marked Not a person).
 */

import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: () => ({ met: true, reason: 'Needs Manage on Cloud tenants' }),
}));
vi.mock('./use-remove-contact', () => ({ useRemoveContact: () => ({ menuActions: [], confirmation: null }) }));
vi.mock('./use-mark-not-a-person', () => ({
  canMarkNotAPerson: () => false,
  useMarkNotAPerson: () => ({ menuActions: [], confirmation: null }),
}));
vi.mock('../user-detail/user-detail-header', () => ({
  readOnlyAdornment: () => null,
  UserTitle: ({ adornment }: { adornment?: ReactNode }) => <div>{adornment}</div>,
}));

import { ProfileTitle } from './profile-title';

let container: HTMLDivElement;
let root: Root;
let consoleError: MockInstance<typeof console.error>;

/** React warns about a missing key once per component, so every render is watched, not only the last test's. */
function keyWarnings() {
  return consoleError.mock.calls.filter(call => String(call[0]).includes('unique "key"'));
}

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function render(profile: { deprovisionedSince: string | null; notAPerson: boolean }) {
  const key = {
    id: 'p-1',
    displayName: 'Jane Doe',
    jobTitle: null,
    linkedAccounts: [{ id: 'l-1', state: 'ACTIVE' }],
    ...profile,
  };
  act(() => root.render(<ProfileTitle profile={key as never} account={null} />));
}

describe('ProfileTitle marks', () => {
  it('shows the Not a person mark on a profile marked not a person', () => {
    render({ deprovisionedSince: null, notAPerson: true });
    expect(container.textContent).toContain('Not a person');
    expect(keyWarnings()).toEqual([]);
  });

  it('keys each mark when Deprovisioned and Not a person show together', () => {
    render({ deprovisionedSince: '2026-12-01T10:00:00Z', notAPerson: true });
    expect(container.textContent).toContain('Not a person');
    expect(container.textContent).toContain('Deprovisioned');
    expect(keyWarnings()).toEqual([]);
  });

  it('shows no mark on a person who is neither', () => {
    render({ deprovisionedSince: null, notAPerson: false });
    expect(container.textContent).toBe('');
  });
});
