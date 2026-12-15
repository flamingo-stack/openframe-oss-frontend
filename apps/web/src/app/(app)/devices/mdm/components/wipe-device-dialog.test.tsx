/**
 * Wipe Device: the button waits for the device's name, typed as shown (case included, spaces around it ignored), and
 * the wipe goes out with what was typed. A sent wipe toasts and closes; a refused one keeps the dialog open. A
 * dialog cancelled with the name typed asks for it again the next time it opens.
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
    onClose,
    primary,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;
    primary: { label: string; onClick: () => void; disabled?: boolean };
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        <button type="button" data-action="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" data-action="primary" disabled={primary.disabled} onClick={primary.onClick}>
          {primary.label}
        </button>
      </div>
    ) : null,
  MdmDialogText: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

import { confirmsWipe, WipeDeviceDialog } from './wipe-device-dialog';

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();

function render(open: boolean) {
  act(() => root.render(<WipeDeviceDialog open={open} onClose={onClose} machineId="machine-7" name="NW-LT-007" />));
}

beforeEach(() => {
  commits.length = 0;
  toast.mockReset();
  onClose.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  render(true);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const input = () => container.querySelector('input') as HTMLInputElement;
const wipeButton = () => container.querySelector('[data-action="primary"]') as HTMLButtonElement;
const cancelButton = () => container.querySelector('[data-action="secondary"]') as HTMLButtonElement;

function type(value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressEnter() {
  act(() => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

describe('confirmsWipe', () => {
  it.each([
    ['NW-LT-007', 'NW-LT-007', true],
    ['  NW-LT-007 ', 'NW-LT-007', true],
    ['nw-lt-007', 'NW-LT-007', false],
    ['NW-LT-00', 'NW-LT-007', false],
    ['', '', false],
    ['  ', ' ', false],
  ])('%j confirms %j: %s', (typed, name, expected) => {
    expect(confirmsWipe(typed, name)).toBe(expected);
  });
});

describe('WipeDeviceDialog', () => {
  it('asks for the name it shows and keeps Wipe Device disabled until it is typed', () => {
    expect(container.textContent).toContain('Type NW-LT-007 to confirm');
    expect(wipeButton().disabled).toBe(true);

    type('nw-lt-007');
    expect(wipeButton().disabled).toBe(true);
    pressEnter();
    expect(commits).toHaveLength(0);

    type(' NW-LT-007 ');
    expect(wipeButton().disabled).toBe(false);
  });

  it('sends the typed name, then toasts and closes once the wipe is sent', () => {
    type(' NW-LT-007 ');
    pressEnter();

    expect(commits).toHaveLength(1);
    expect(commits[0]?.variables).toEqual({ input: { machineId: 'machine-7', confirmation: 'NW-LT-007' } });

    act(() => commits[0]?.onCompleted());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Wipe sent', variant: 'success' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open with an error toast when the wipe is refused', () => {
    type('NW-LT-007');
    act(() => wipeButton().click());
    act(() => commits[0]?.onError(new Error('Confirmation does not match')));

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't wipe the device", variant: 'destructive' }),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  // It stays mounted between opens on the same device: without the reset it would reopen confirmed.
  it('asks for the name again when it is cancelled with the name typed and opened again', () => {
    type('NW-LT-007');
    act(() => cancelButton().click());
    expect(onClose).toHaveBeenCalledTimes(1);
    render(false);
    render(true);

    expect(input().value).toBe('');
    expect(wipeButton().disabled).toBe(true);
  });
});
