/**
 * While a desktop sign-in waits on the browser the tabs show the waiting screen in place of the form,
 * and the form must come back as the user left it — hidden, never unmounted.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginDesktopSignInWait } from '@/lib/desktop-sign-in-wait';
import { AuthTabsShell } from './auth-tabs-shell';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/auth/login',
}));
const shell = vi.hoisted(() => ({ loginOnly: false }));
vi.mock('@/app/hooks/use-login-only-mobile-shell', () => ({ useLoginOnlyMobileShell: () => shell.loginOnly }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  AuthShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CompactAuthShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TabSelector: () => null,
}));

let root: Root;
let container: HTMLDivElement;

function render() {
  act(() => {
    root.render(
      <AuthTabsShell>
        <input aria-label="Email" defaultValue="" />
      </AuthTabsShell>,
    );
  });
}

const newHereLink = () => container.querySelector('a[href="https://www.flamingo.run/"]');

beforeEach(() => {
  shell.loginOnly = false;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('AuthTabsShell', () => {
  it('swaps the form for the waiting screen and brings it back with what was typed', () => {
    render();
    const input = container.querySelector('input') as HTMLInputElement;
    input.value = 'owner@acme.example';

    let end: () => void = () => {};
    act(() => {
      end = beginDesktopSignInWait({ loginUrl: 'https://auth.example/login', deadline: Date.now() + 60_000 });
    });

    expect(container.textContent).toContain('Finish signing in your browser');
    expect(input.closest('.hidden')).not.toBeNull();
    expect(newHereLink()).toBeNull();

    act(() => end());

    expect(container.textContent).not.toContain('Finish signing in your browser');
    expect(container.querySelector('input')).toBe(input);
    expect(input.closest('.hidden')).toBeNull();
    expect(input.value).toBe('owner@acme.example');
  });

  it('sends a new visitor to flamingo.run with a plain link under the form', () => {
    render();
    expect(newHereLink()?.textContent).toBe('Start at flamingo.run');
    expect(newHereLink()?.parentElement?.textContent).toBe('New here? Start at flamingo.run');
  });

  it('shows no way to sign up elsewhere in the login-only phone app', () => {
    shell.loginOnly = true;
    render();
    expect(container.querySelector('input')).not.toBeNull();
    expect(newHereLink()).toBeNull();
  });
});
