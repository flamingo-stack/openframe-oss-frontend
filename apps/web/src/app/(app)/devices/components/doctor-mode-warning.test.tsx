/**
 * Add device's doctor command (CU-17tkuw6f2ab): it downloads the client from this tenant with an `x-machine-id`,
 * never from a placeholder address, runs `doctor` from what it downloaded, and every copy hands out its own id.
 * The full text per platform is pinned in device-command-utils.test.ts.
 */
import type { OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoctorCommand, MACHINE_ID_HEADER } from '../utils/device-command-utils';
import { DoctorModeWarning } from './doctor-mode-warning';

const TENANT = 'https://tenant.example.com';

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async () => {
  const { fakeCopyToClipboard } = await import('@/lib/__tests__/fake-copy-to-clipboard');
  const toast = vi.fn();
  return { useToast: () => ({ toast }), useCopyToClipboard: fakeCopyToClipboard(toast) };
});
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => TENANT } }));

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

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let container: HTMLDivElement;
let root: Root;
let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(platform: OSPlatformId) {
  act(() => root.render(<DoctorModeWarning platform={platform} />));
}

/** The command the block shows: the one row of its list, whose copy button is labelled after it. */
function shownCommand(): string {
  const label = container.querySelector('button[aria-label^="Copy "]')?.getAttribute('aria-label');
  if (!label) throw new Error('no copy button in the doctor block');
  return label.slice('Copy '.length);
}

/** The header value as each shell's download line carries it. */
function machineIdOf(command: string, platform: OSPlatformId): string {
  const pattern =
    platform === 'windows'
      ? new RegExp(`-Headers @\\{ '${MACHINE_ID_HEADER}' = '([^']*)' \\}`)
      : new RegExp(`-H '${MACHINE_ID_HEADER}: ([^']*)'`);
  const match = command.match(pattern);
  if (!match) throw new Error(`no ${MACHINE_ID_HEADER} header in: ${command}`);
  return match[1];
}

async function clickCopy() {
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label^="Copy "]')?.click());
}

describe('DoctorModeWarning', () => {
  it.each<OSPlatformId>(['windows', 'darwin'])(
    '%s: shows the doctor command that downloads the client from this tenant',
    platform => {
      render(platform);

      const command = shownCommand();
      const machineId = machineIdOf(command, platform);
      expect(machineId).toMatch(UUID_V4);
      expect(command).toBe(buildDoctorCommand({ platform, downloadBaseUrl: TENANT, machineId }));
      expect(command).toContain(`${TENANT}/v0/api/assets/download?agent=client&platform=`);
      expect(command).not.toContain('github.com/openframe-client');
    },
  );

  it('windows: runs doctor from the downloaded client', () => {
    render('windows');

    expect(shownCommand().endsWith("; & '.\\openframe-client.exe' doctor")).toBe(true);
  });

  it('darwin: runs doctor from the downloaded client under sudo', () => {
    render('darwin');

    expect(shownCommand().endsWith(' && sudo ./openframe-client doctor')).toBe(true);
  });

  it('copies the command it shows, then shows a new id for the next copy', async () => {
    render('darwin');
    const first = shownCommand();

    await clickCopy();
    expect(writeText).toHaveBeenLastCalledWith(first);

    const second = shownCommand();
    expect(machineIdOf(second, 'darwin')).not.toBe(machineIdOf(first, 'darwin'));

    await clickCopy();
    expect(writeText).toHaveBeenLastCalledWith(second);
  });
});
