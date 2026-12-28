/**
 * The welcome step's installer menu: an installer from the server's download
 * list downloads in this window at every width (a new tab would be left on the
 * address the link redirects to), and an installer the list lacks sends the
 * user to the Download Apps page.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';

interface MenuItem {
  id: string;
  label: string;
  href: string;
  openInNewTab: boolean;
}

const state = vi.hoisted(() => ({
  desktop: [] as { kind: string; os: string; architecture?: string; url: string }[],
  items: [] as MenuItem[],
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useDownloads: () => ({ data: { desktop: state.desktop }, isLoading: false }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  Button: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  DropdownButton: ({ items }: { items: MenuItem[] }) => {
    state.items = items;
    return null;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({ AgentMark: () => null }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/icons-v2', () => ({
  AppleLogoIcon: () => null,
  Globe01Icon: () => null,
}));
vi.mock('@/app/hooks/use-is-desktop-shell', () => ({ useIsDesktopShell: () => false }));
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isDesktopShell: () => false,
}));
vi.mock('../components/setup-heading', () => ({ SetupHeading: () => null }));

import { WelcomeStep } from './welcome-step';

const INSTALLER = 'https://example.test/v0/api/assets/download?agent=desktop&platform=';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  state.desktop = [];
  state.items = [];
});

function render() {
  act(() => root.render(<WelcomeStep onContinue={vi.fn()} />));
}

describe('WelcomeStep installer menu', () => {
  it('downloads every installer in this window', () => {
    state.desktop = [
      { kind: 'binary', os: 'mac', url: `${INSTALLER}macos` },
      { kind: 'binary', os: 'windows', architecture: 'x64', url: `${INSTALLER}windows` },
      { kind: 'binary', os: 'windows', architecture: 'arm64', url: `${INSTALLER}windows-arm64` },
    ];
    render();

    expect(state.items).toEqual([
      expect.objectContaining({ id: 'macos', href: `${INSTALLER}macos`, openInNewTab: false }),
      expect.objectContaining({ id: 'windows-x64', href: `${INSTALLER}windows`, openInNewTab: false }),
      expect.objectContaining({ id: 'windows-arm64', href: `${INSTALLER}windows-arm64`, openInNewTab: false }),
    ]);
  });

  it('sends an installer the list lacks to the Download Apps page', () => {
    state.desktop = [{ kind: 'binary', os: 'mac', url: `${INSTALLER}macos` }];
    render();

    const windows = state.items.filter(item => item.id !== 'macos');
    expect(windows).toHaveLength(2);
    for (const item of windows) {
      expect(item).toMatchObject({ href: routes.settings.downloadApps, openInNewTab: false });
    }
  });
});
