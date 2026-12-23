/**
 * How to unlock: Show Recovery Key asks for the key and puts the key's dialog in place of the how-to; Copy copies the
 * key, Done closes it. The dialog never reopens on a key it showed: the next open asks again (and is recorded again).
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Commit {
  variables: unknown;
  onCompleted: (data: unknown) => void;
  onError: (error: Error) => void;
}

const { commits, toast } = vi.hoisted(() => ({ commits: [] as Commit[], toast: vi.fn() }));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useMutation: () => [(config: Commit) => commits.push(config), false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async () => {
  const { fakeCopyToClipboard } = await import('@/lib/__tests__/fake-copy-to-clipboard');
  return { useToast: () => ({ toast }), useCopyToClipboard: fakeCopyToClipboard(toast) };
});
vi.mock('./mdm-dialog', () => ({
  MdmDialog: ({
    open,
    title,
    children,
    onClose,
    primary,
    secondary,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;
    primary: { label: string; onClick: () => void };
    secondary?: { label: string; onClick: () => void };
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        <button type="button" data-action="secondary" onClick={secondary?.onClick ?? onClose}>
          {secondary?.label ?? 'Cancel'}
        </button>
        <button type="button" data-action="primary" onClick={primary.onClick}>
          {primary.label}
        </button>
      </div>
    ) : null,
}));

import { UnlockDeviceDialog } from './unlock-device-dialog';

const KEY = {
  key: '123456-234567-345678-456789-567890-678901-789012-890123',
  keyProtectorId: '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77',
  drive: 'C:',
  storedAt: '2026-11-20T17:02:00Z',
};

let container: HTMLDivElement;
let root: Root;
let open: boolean;
const onClose = vi.fn(() => {
  open = false;
});

function render() {
  act(() => root.render(<UnlockDeviceDialog open={open} onClose={onClose} machineId="machine-11" name="NW-LT-011" />));
}

const dialogTitle = () => container.querySelector('[role="dialog"]')?.getAttribute('aria-label');
const click = (action: 'primary' | 'secondary') =>
  act(() => (container.querySelector(`[data-action="${action}"]`) as HTMLButtonElement).click());

beforeEach(() => {
  commits.length = 0;
  toast.mockReset();
  onClose.mockClear();
  open = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('UnlockDeviceDialog', () => {
  it('shows the recovery key in place of the how-to once it is revealed', () => {
    expect(dialogTitle()).toBe('How to unlock NW-LT-011');

    click('primary');
    expect(commits[0]?.variables).toEqual({ machineId: 'machine-11' });
    act(() => commits[0]?.onCompleted({ revealRecoveryKey: KEY }));

    expect(dialogTitle()).toBe('BitLocker recovery key');
    expect(container.textContent).toContain(KEY.key);
    expect(container.textContent).toContain(KEY.keyProtectorId);
  });

  it('copies the key', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    click('primary');
    act(() => commits[0]?.onCompleted({ revealRecoveryKey: KEY }));
    await act(async () => {
      (container.querySelector('[data-action="secondary"]') as HTMLButtonElement).click();
    });

    expect(writeText).toHaveBeenCalledWith(KEY.key);
  });

  // It stays mounted between opens on the same device: without the reset it would reopen on the old key, asking (and
  // recording) nothing.
  it('asks for the key again when it is closed with Done and opened again', () => {
    click('primary');
    act(() => commits[0]?.onCompleted({ revealRecoveryKey: KEY }));
    click('primary');
    expect(onClose).toHaveBeenCalledTimes(1);
    render();
    open = true;
    render();

    expect(dialogTitle()).toBe('How to unlock NW-LT-011');
    expect(container.textContent).not.toContain(KEY.key);
    click('primary');
    expect(commits).toHaveLength(2);
  });

  it('stays on the how-to with an error toast when the key is refused', () => {
    click('primary');
    act(() => commits[0]?.onError(new Error('No recovery key stored')));

    expect(dialogTitle()).toBe('How to unlock NW-LT-011');
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't show the recovery key", variant: 'destructive' }),
    );
  });
});
