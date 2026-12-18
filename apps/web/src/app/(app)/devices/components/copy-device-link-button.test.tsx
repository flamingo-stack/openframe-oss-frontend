/**
 * The device page's "Copy device link" (CU-17tkuw6g9pj): in the desktop app only, the device's web address on the
 * clipboard, never the app's own origin.
 */

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShellKind } from '@/lib/platform';

const env = vi.hoisted(() => ({ shell: 'desktop' as ShellKind, tenantHost: '' }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/lib/platform', () => ({
  isAppShell: () => env.shell !== 'web',
  isDesktopShell: () => env.shell === 'desktop',
  isMobileShell: () => env.shell === 'mobile',
}));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => env.tenantHost } }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async () => {
  const { fakeCopyToClipboard } = await import('@/lib/__tests__/fake-copy-to-clipboard');
  return { useToast: () => ({ toast }), useCopyToClipboard: fakeCopyToClipboard(toast) };
});

import { CopyDeviceLinkButton } from './copy-device-link-button';

let container: HTMLDivElement;
let root: Root;
const writeText = vi.fn(async (_text: string) => {});

beforeEach(() => {
  env.shell = 'desktop';
  env.tenantHost = 'https://acme.openframe.ai';
  toast.mockClear();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(loading = false) {
  act(() =>
    root.render(
      <LoadingWhen loading={loading}>
        <CopyDeviceLinkButton deviceId="m-1" />
      </LoadingWhen>,
    ),
  );
}

const button = () => container.querySelector('button');

async function click() {
  await act(async () => button()?.click());
}

describe('Copy device link (CU-17tkuw6g9pj)', () => {
  it("copies the device page on the workspace's web address", async () => {
    render();
    expect(button()?.getAttribute('aria-label')).toBe('Copy device link');
    await click();
    expect(writeText).toHaveBeenCalledWith('https://acme.openframe.ai/devices/details?id=m-1');
    expect(toast).toHaveBeenCalledWith({
      title: 'Copied',
      description: 'Device link copied to clipboard',
      variant: 'success',
    });
  });

  it.each<ShellKind>(['web', 'mobile'])('draws nothing on %s, loading or not', shell => {
    env.shell = shell;
    render(true);
    expect(container.innerHTML).toBe('');
    render();
    expect(container.innerHTML).toBe('');
  });

  it('holds its place without a button while the device is read', () => {
    render(true);
    expect(button()).toBeNull();
    expect(container.innerHTML).not.toBe('');
  });

  it('copies nothing while the workspace address is unknown, though the Windows shell runs on an http origin', async () => {
    env.tenantHost = '';
    // The test page's own origin is http, as `http://tauri.localhost` is.
    expect(window.location.origin).toMatch(/^http:/);
    render();
    await click();
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't copy the link", variant: 'destructive' }),
    );
  });

  it('shows the link in the toast when the clipboard refuses it', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    render();
    await click();
    expect(toast).toHaveBeenCalledWith({
      title: "Couldn't copy the link",
      description: 'https://acme.openframe.ai/devices/details?id=m-1',
      variant: 'destructive',
    });
  });
});
