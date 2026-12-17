/**
 * The composer moves between the dock under the page and the chat column as one DOM node.
 * Detaching a node blurs what is focused in it, so the slot that takes it gives the focus back:
 * after the first send from a page's composer in one column the caret stays in the message box
 * and Esc still stops the reply (CU-17tkuw6fxar). Focus the user put elsewhere stays there.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ManhattanComposerPlace, ManhattanComposerPortal, ManhattanComposerSlot } from './manhattan-composer-host';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Shell({ place }: { place: ManhattanComposerPlace | null }) {
  return (
    <>
      <div data-testid="page-dock">
        <ManhattanComposerSlot place="page" active={place === 'page'} />
      </div>
      <button type="button" data-testid="outside">
        Close
      </button>
      <div data-testid="column-dock">
        <ManhattanComposerSlot place="column" active={place === 'column'} />
      </div>
      <ManhattanComposerPortal>
        <textarea aria-label="Message" />
      </ManhattanComposerPortal>
    </>
  );
}

let container: HTMLDivElement;
let root: Root;

function render(place: ManhattanComposerPlace | null) {
  act(() => root.render(<Shell place={place} />));
}

const textarea = () => container.querySelector('textarea') as HTMLTextAreaElement;
const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ManhattanComposerSlot', () => {
  it('keeps the message box focused when the composer moves from the page to the column', () => {
    render('page');
    render('page'); // the portal renders once a slot holds the host
    textarea().focus();
    expect(document.activeElement).toBe(textarea());

    render('column');

    expect(byTestId('column-dock').contains(textarea())).toBe(true);
    expect(document.activeElement).toBe(textarea());
  });

  it('keeps it focused on the way back to the page too', () => {
    render('column');
    render('column');
    textarea().focus();

    render('page');

    expect(byTestId('page-dock').contains(textarea())).toBe(true);
    expect(document.activeElement).toBe(textarea());
  });

  it('does not pull focus into the composer when it was elsewhere', () => {
    render('column');
    render('column');
    byTestId('outside').focus();

    render('page');

    expect(document.activeElement).toBe(byTestId('outside'));
  });

  it('does not focus the composer when focus left it before the next move', async () => {
    render('page');
    render('page');
    textarea().focus();
    render('column');
    // The user leaves the composer; focus falls to the body.
    textarea().blur();
    await Promise.resolve();

    render('page');

    expect(document.activeElement).toBe(document.body);
  });

  it('forgets the focus once the commit of the move is over, when no slot took the composer in it', async () => {
    render('page');
    render('page');
    textarea().focus();
    // No slot active: the composer leaves the page and hangs nowhere; focus falls to the body.
    render(null);
    expect(document.activeElement).toBe(document.body);
    await Promise.resolve();

    render('column');

    expect(byTestId('column-dock').contains(textarea())).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });
});
