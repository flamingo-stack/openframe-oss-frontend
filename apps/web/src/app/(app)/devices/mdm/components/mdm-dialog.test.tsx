/**
 * The MDM dialogs' frame: while the primary action is on its way its button spins and the user can't close the dialog
 * (Cancel is greyed; Escape, the backdrop and the close button are ignored); once nothing is pending each of them closes
 * it. The primary button is greyed when its action says so.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MdmDialog } from './mdm-dialog';

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const onPrimary = vi.fn();

function render({ pending = false, primaryDisabled = false } = {}) {
  act(() =>
    root.render(
      <MdmDialog
        open
        onClose={onClose}
        title="Lock NW-LT-007?"
        primary={{ label: 'Lock Device', variant: 'destructive', onClick: onPrimary, disabled: primaryDisabled }}
        pending={pending}
      >
        <p>It locks at its next check-in.</p>
      </MdmDialog>,
    ),
  );
}

// The modal is portalled to <body>.
const button = (name: string) =>
  [...document.body.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === name || element.textContent === name,
  ) as HTMLButtonElement;
const backdrop = () => document.body.querySelector('[aria-hidden="true"].bg-ods-overlay') as HTMLDivElement;

const closeBy: Record<string, () => void> = {
  Escape: () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  'the backdrop': () => backdrop().click(),
  'the close button': () => button('Close').click(),
  Cancel: () => button('Cancel').click(),
};

beforeEach(() => {
  onClose.mockReset();
  onPrimary.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('MdmDialog', () => {
  it.each(Object.keys(closeBy))('closes on %s once nothing is pending', way => {
    render();
    act(() => closeBy[way]?.());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(Object.keys(closeBy))('stays open on %s while the primary action is on its way', way => {
    render({ pending: true });
    act(() => closeBy[way]?.());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('greys both buttons while the primary action is on its way, so it is not sent twice', () => {
    render({ pending: true });

    expect(button('Cancel').disabled).toBe(true);
    expect(button('Lock Device').disabled).toBe(true);
  });

  it('greys the primary button when its action says so', () => {
    render({ primaryDisabled: true });
    act(() => button('Lock Device').click());

    expect(button('Lock Device').disabled).toBe(true);
    expect(onPrimary).not.toHaveBeenCalled();
  });
});
