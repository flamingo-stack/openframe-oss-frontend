/**
 * Configuration Profiles are not on in every environment (`windows-mdm-profiles`). While the flag is read only a link
 * to the tab keeps it, drawn in a loading scope (it reads nothing); any other address draws the strip without it, so
 * the strip never shows a tab that then goes.
 */

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/monitoring',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The tabs are stand-ins (the real ones read Relay and Fleet): which one is open, and whether it sits in a loading scope.
vi.mock('./profiles/profiles-list', () => ({ WindowsProfiles: () => <Scope name="profiles" /> }));
vi.mock('./profiles/profiles-table', () => ({ PROFILES_RESET_PARAMS: [] }));
vi.mock('./components/tabs/policies', () => ({ Policies: () => <Scope name="policies" />, POLICIES_PAGER_PARAMS: [] }));
vi.mock('./components/tabs/queries', () => ({ Queries: () => <Scope name="queries" />, QUERIES_PAGER_PARAMS: [] }));

function Scope({ name }: { name: string }) {
  return <output>{useLoadingScope() ? `${name}, loading` : name}</output>;
}

import Monitoring from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  useFeatureFlagsStore.getState().reset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
  window.__ENV = { NODE_ENV: 'test' };
});

const answer = (enabled: boolean) =>
  act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled }]));
const open = (search: string) => {
  window.history.replaceState(null, '', `/monitoring${search}`);
  act(() => root.render(<Monitoring />));
};
const openTab = () => container.querySelector('output')?.textContent;
const strip = () => container.querySelector('output')?.closest('div')?.textContent ?? '';

describe('a link to Configuration Profiles while the flag is read', () => {
  it('draws the tab in its loading form, then live where the flag is on', () => {
    open('?tab=profiles');
    expect(openTab()).toBe('profiles, loading');
    expect(strip()).toContain('Configuration Profiles');

    answer(true);
    expect(openTab()).toBe('profiles');
  });

  it('opens Policies where the flag is off', () => {
    open('?tab=profiles');
    answer(false);
    expect(openTab()).toBe('policies');
    expect(strip()).not.toContain('Configuration Profiles');
  });

  it('leaves the tab out of the strip at any other address, and adds it with the answer', () => {
    open('');
    expect(openTab()).toBe('policies');
    expect(strip()).not.toContain('Configuration Profiles');

    answer(true);
    expect(strip()).toContain('Configuration Profiles');
  });
});

describe('the other addresses with roles off, the flag read or not', () => {
  it('open the tab they name, and Policies for an unknown one', () => {
    for (const [search, tab] of [
      ['?tab=policies', 'policies'],
      ['?tab=queries', 'queries'],
      ['?tab=policy', 'policies'],
    ]) {
      act(() => useFeatureFlagsStore.getState().reset());
      act(() => root.render(null));
      open(search);
      expect(openTab()).toBe(tab);
      answer(true);
      expect(openTab()).toBe(tab);
    }
  });
});
