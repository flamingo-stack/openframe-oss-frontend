/**
 * Pins what Save Settings announces: a stream setting changed is sent to the agent and toasted; Save with none
 * changed (only "Auto-hide toolbar" ticked, which applies by itself) closes without sending or toasting.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeshDesktop } from '@/lib/meshcentral/meshcentral-desktop';
import type { MeshTunnel } from '@/lib/meshcentral/meshcentral-tunnel';
import { DEFAULT_SETTINGS, type RemoteSettingsConfig } from '@/lib/meshcentral/remote-settings';
import { RemoteSettingsModal } from './remote-settings-modal';

const toast = vi.hoisted(() => vi.fn<(options: Record<string, unknown>) => void>());

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let container: HTMLDivElement;
let root: Root;
const sendBinary = vi.fn();
const onOpenChange = vi.fn<(open: boolean) => void>();
const onSettingsChange = vi.fn<(settings: RemoteSettingsConfig) => void>();
const onAutoHideToolbarChange = vi.fn<(enabled: boolean) => void>();

function render() {
  act(() =>
    root.render(
      <RemoteSettingsModal
        open
        onOpenChange={onOpenChange}
        currentSettings={DEFAULT_SETTINGS}
        desktopRef={{ current: null as MeshDesktop | null }}
        tunnelRef={{ current: { sendBinary } as unknown as MeshTunnel }}
        connectionState={3}
        onSettingsChange={onSettingsChange}
        autoHideToolbar={false}
        onAutoHideToolbarChange={onAutoHideToolbarChange}
      />,
    ),
  );
}

function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  act(() => (element as HTMLElement).click());
}

const button = (name: string) =>
  [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === name) ?? null;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  toast.mockClear();
  sendBinary.mockClear();
  onOpenChange.mockClear();
  onSettingsChange.mockClear();
  onAutoHideToolbarChange.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('RemoteSettingsModal Save Settings', () => {
  it('only "Auto-hide toolbar" ticked: closes without sending to the agent or toasting', () => {
    render();
    click(document.getElementById('auto-hide-toolbar'));
    expect(onAutoHideToolbarChange).toHaveBeenCalledWith(true);

    click(button('Save Settings'));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(sendBinary).not.toHaveBeenCalled();
    expect(onSettingsChange).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('a stream setting changed: sends it to the agent and says so', () => {
    render();
    click(document.getElementById('swap-mouse'));

    click(button('Save Settings'));

    expect(sendBinary).toHaveBeenCalled();
    expect(onSettingsChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, swapMouseButtons: true });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Settings Applied' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
