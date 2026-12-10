/**
 * Where New Chat on a page starts the new chat in the chat column beside it (CU-17tkuw6dvzc):
 * the Manhattan v2 centre with two columns on a known-wide window; everywhere else it goes home.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useManhattanCentreStore } from './manhattan-centre-store';
import { ManhattanDockContext } from './manhattan-dock-context';
import { useShowColumnForNewChat } from './use-show-column-for-new-chat';

const { viewport } = vi.hoisted(() => ({ viewport: { mdUp: true as boolean | undefined } }));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useMdUp: () => viewport.mdUp }));

let container: HTMLDivElement;
let root: Root;
const seen = vi.fn<(showColumn: (() => void) | undefined) => void>();

function Probe() {
  seen(useShowColumnForNewChat());
  return null;
}

/** What the hook returned on its last render. */
const shown = () => seen.mock.lastCall?.[0];

function render(manhattan: boolean) {
  act(() =>
    root.render(
      <ManhattanDockContext.Provider value={manhattan}>
        <Probe />
      </ManhattanDockContext.Provider>,
    ),
  );
  return shown();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  seen.mockReset();
  viewport.mdUp = true;
  useManhattanCentreStore.setState({ chatView: 'hidden', whatToAskInColumn: true, compact: false });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useShowColumnForNewChat', () => {
  it('with two columns, puts the chat column beside the page and lets "What to ask Mingo?" go', () => {
    const showColumn = render(true);
    expect(showColumn).toBeTypeOf('function');

    act(() => showColumn?.());
    expect(useManhattanCentreStore.getState().chatView).toBe('split');
    expect(useManhattanCentreStore.getState().whatToAskInColumn).toBe(false);
  });

  it('changes nothing until it is called', () => {
    render(true);
    expect(useManhattanCentreStore.getState().chatView).toBe('hidden');
    expect(useManhattanCentreStore.getState().whatToAskInColumn).toBe(true);
  });

  it('is undefined in the Mingo-first shell: no column, the new chat goes home', () => {
    expect(render(false)).toBeUndefined();
  });

  it('is undefined in one column', () => {
    useManhattanCentreStore.setState({ compact: true });
    expect(render(true)).toBeUndefined();
  });

  it.each([
    ['on a phone', false],
    ['before the viewport is known', undefined],
  ] as const)('is undefined %s', (_name, mdUp) => {
    viewport.mdUp = mdUp;
    expect(render(true)).toBeUndefined();
  });

  it('follows the window: one column folding back to two gives it again', () => {
    useManhattanCentreStore.setState({ compact: true });
    expect(render(true)).toBeUndefined();

    act(() => useManhattanCentreStore.setState({ compact: false }));
    expect(shown()).toBeTypeOf('function');
  });
});
