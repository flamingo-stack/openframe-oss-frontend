/**
 * Whether a person has Mingo (RBAC, CU-17tkuw6b73x), over the real gates: what may be asked (`useMingoAccess`), what is
 * drawn while the answer is read again (`useMingoHidden`), and what the shell keeps for the next load (`useMingoShell`).
 */

import { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { NO_MINGO_SEED_ATTRIBUTE, readNoMingo, storeNoMingo } from '@/lib/no-mingo-seed';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { everythingBut, type TestPerson } from './permission-gate.fixtures';
import { type MingoAccess, useMingoAccess, useMingoHidden, useMingoShell } from './use-mingo-access';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);

const WITHOUT_MINGO = everythingBut('MINGO_VIEW', 'MINGO_MANAGE');

let root: Root;
let container: HTMLDivElement;

const signIn = (id: string) => useAuthStore.setState({ user: { id, email: `${id}@example.com` } } as never);
const roles = (enabled: boolean) => useFeatureFlagsStore.getState().setFlags([{ name: 'roles', enabled }]);
const marked = () => document.documentElement.hasAttribute(NO_MINGO_SEED_ATTRIBUTE);

function Access() {
  return <p>{JSON.stringify([useMingoAccess(), useMingoHidden()])}</p>;
}
function Shell({ enabled }: { enabled: boolean }) {
  const { access, hidden } = useMingoShell(enabled);
  return <p>{JSON.stringify([access, hidden])}</p>;
}

/** `[access, hidden]` as the hooks answer now. */
function read(element = <Access />): [MingoAccess, boolean] {
  act(() => root.render(element));
  return JSON.parse(container.textContent ?? '');
}
const shell = (enabled = true) => read(<Shell enabled={enabled} />);

beforeEach(() => {
  person.me = null;
  signIn('u-1');
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  useFeatureFlagsStore.getState().reset();
  useAuthStore.setState({ user: null } as never);
  window.localStorage.clear();
  document.documentElement.removeAttribute(NO_MINGO_SEED_ATTRIBUTE);
});

describe('useMingoAccess and useMingoHidden', () => {
  it('hide Mingo without View on it, and only then', () => {
    roles(true);
    person.me = WITHOUT_MINGO;
    expect(read()).toEqual(['hidden', true]);
    person.me = everythingBut('MINGO_MANAGE');
    expect(read()).toEqual(['shown', false]);
  });

  it('show it to everyone with roles off', () => {
    roles(false);
    person.me = WITHOUT_MINGO;
    expect(read()).toEqual(['shown', false]);
  });

  it("wait for `/me` and the roles flag in today's loading form", () => {
    roles(true);
    expect(read()).toEqual(['loading', false]);
    useFeatureFlagsStore.getState().reset();
    person.me = WITHOUT_MINGO;
    expect(read()).toEqual(['loading', false]);
  });

  it('draw the last answer meanwhile, for the same person only; it never answers a request', () => {
    storeNoMingo('u-1', true);
    expect(read()).toEqual(['loading', true]);
    signIn('u-2');
    expect(read()).toEqual(['loading', false]);
  });

  it('follow the live answer over the kept one', () => {
    storeNoMingo('u-1', true);
    roles(true);
    person.me = everythingBut();
    expect(read()).toEqual(['shown', false]);
  });
});

describe('useMingoShell', () => {
  it('keeps a definite no for the next load and marks <html>, and takes both back when the role gains Mingo', () => {
    roles(true);
    expect(shell()).toEqual(['loading', false]);
    expect([readNoMingo('u-1'), marked()]).toEqual([false, false]);

    person.me = WITHOUT_MINGO;
    expect(shell()).toEqual(['hidden', true]);
    expect([readNoMingo('u-1'), marked()]).toEqual([true, true]);

    person.me = everythingBut();
    expect(shell()).toEqual(['shown', false]);
    expect([readNoMingo('u-1'), marked()]).toEqual([false, false]);
  });

  it('keeps the kept no while the answer is only awaited', () => {
    storeNoMingo('u-1', true);
    expect(shell()).toEqual(['loading', true]);
    expect([readNoMingo('u-1'), marked()]).toEqual([true, true]);
  });

  it("leaves the head script's mark alone while the page hydrates, which knows no kept answer yet", async () => {
    storeNoMingo('u-1', true);
    document.documentElement.setAttribute(NO_MINGO_SEED_ATTRIBUTE, '');
    act(() => root.unmount());
    container.innerHTML = renderToString(<Shell enabled />);
    expect(container.textContent).toBe(JSON.stringify(['loading', false]));
    const toggle = vi.spyOn(document.documentElement, 'toggleAttribute');
    await act(async () => {
      root = hydrateRoot(container, <Shell enabled />);
    });
    expect(container.textContent).toBe(JSON.stringify(['loading', true]));
    expect(toggle.mock.calls).not.toContainEqual([NO_MINGO_SEED_ATTRIBUTE, false]);
    expect(marked()).toBe(true);
    toggle.mockRestore();
  });

  it('takes the mark off when roles go off', () => {
    storeNoMingo('u-1', true);
    document.documentElement.setAttribute(NO_MINGO_SEED_ATTRIBUTE, '');
    roles(false);
    person.me = WITHOUT_MINGO;
    expect(shell()).toEqual(['shown', false]);
    expect([readNoMingo('u-1'), marked()]).toEqual([false, false]);
  });

  it('hides nothing and keeps nothing where the tenant has no Mingo at all', () => {
    roles(true);
    person.me = WITHOUT_MINGO;
    expect(shell(false)).toEqual(['hidden', false]);
    expect([readNoMingo('u-1'), marked()]).toEqual([false, false]);
  });
});
