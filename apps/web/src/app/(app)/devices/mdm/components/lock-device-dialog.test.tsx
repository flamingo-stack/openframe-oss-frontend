/**
 * Lock Device: an offline device says the lock waits for it; the lock goes out for the device, and a sent lock toasts
 * and closes. A refused one keeps the dialog open and says why in an error toast.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Commit {
  variables: unknown;
  onCompleted: () => void;
  onError: (error: Error) => void;
}

const { commits, toast } = vi.hoisted(() => ({ commits: [] as Commit[], toast: vi.fn() }));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useMutation: () => [(config: Commit) => commits.push(config), false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('./mdm-dialog', () => ({
  MdmDialog: ({
    open,
    title,
    children,
    primary,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    primary: { label: string; onClick: () => void };
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        <button type="button" data-action="primary" onClick={primary.onClick}>
          {primary.label}
        </button>
      </div>
    ) : null,
  MdmDialogText: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

import { LockDeviceDialog } from './lock-device-dialog';

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();

beforeEach(() => {
  commits.length = 0;
  toast.mockReset();
  onClose.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(connectivity: string | null, lastSeen?: string) {
  act(() =>
    root.render(
      <LockDeviceDialog
        open
        onClose={onClose}
        device={{ machineId: 'machine-11', connectivity, lastSeen }}
        name="NW-LT-011"
      />,
    ),
  );
}

describe('LockDeviceDialog', () => {
  it('says the lock waits for an offline device', () => {
    render('OFFLINE', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());

    expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Lock NW-LT-011?');
    expect(container.textContent).toMatch(
      /Offline · last seen .+\. The lock runs the next time the device is online\./,
    );
  });

  it('says nothing about waiting for an online device', () => {
    render('ONLINE');

    expect(container.textContent).not.toContain('The lock runs the next time');
  });

  it('locks the device, then toasts and closes once the lock is sent', () => {
    render('ONLINE');
    act(() => (container.querySelector('[data-action="primary"]') as HTMLButtonElement).click());

    expect(commits[0]?.variables).toEqual({ input: { machineId: 'machine-11' } });
    act(() => commits[0]?.onCompleted());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lock sent', variant: 'success' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "the server's reason",
      Object.assign(new Error('Relay request failed'), { source: { errors: [{ message: 'BitLocker is off' }] } }),
      'BitLocker is off',
    ],
    ['"The lock was not sent." when the server gives no reason', new Error(''), 'The lock was not sent.'],
  ])('stays open when the lock is refused, and its error toast says %s', (_case, error, description) => {
    render('ONLINE');
    act(() => (container.querySelector('[data-action="primary"]') as HTMLButtonElement).click());
    act(() => commits[0]?.onError(error));

    expect(toast).toHaveBeenCalledWith({ title: "Couldn't lock the device", description, variant: 'destructive' });
    expect(onClose).not.toHaveBeenCalled();
  });
});
