/**
 * "Needs you" dismissals: acting on an approval or a ticket stores it as dismissed on this device;
 * opening an incident stores nothing, so the incident stays in the queue while it is NEW.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NeedsYouDismissed, NeedsYouRow } from './needs-you-rows';
import { useNeedsYouDismissed } from './use-needs-you-dismissed';

let state: [NeedsYouDismissed, (row: NeedsYouRow) => void] | undefined;
let container: HTMLDivElement;
let root: Root;

function Probe() {
  const next = useNeedsYouDismissed();
  useEffect(() => {
    state = next;
  });
  return null;
}

function row(entity: NeedsYouRow['entity'], key: string): NeedsYouRow {
  return { key, entity, name: key, detail: '', reason: 'r', tone: 'warning', href: `/${key}`, at: 1, subjects: [key] };
}

beforeEach(async () => {
  window.localStorage.clear();
  state = undefined;
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  window.localStorage.clear();
});

describe('useNeedsYouDismissed', () => {
  it('dismisses an approval and a ticket the user acted on', async () => {
    await act(async () => {
      state?.[1](row('approval', 'approval:1'));
      state?.[1](row('ticket', 'ticket:1'));
    });
    expect(Object.keys(state?.[0] ?? {}).sort()).toEqual(['approval:1', 'ticket:1']);
  });

  it('does not dismiss an incident the user opened', async () => {
    await act(async () => state?.[1](row('incident', 'incident:1')));
    expect(state?.[0]).toEqual({});
    expect(Object.keys(window.localStorage)).toEqual([]);
  });
});
