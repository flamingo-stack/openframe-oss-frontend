/**
 * The open view an entity page sets carries the page it was set on, so a chat page opened from there finds the
 * record once the page is gone (`openerView`): its path and `?id=`, not its tab.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useMingoContextStore } from '../stores/mingo-context-store';
import { type TrackOpenViewInput, useTrackOpenView } from './use-track-open-view';

let container: HTMLDivElement;
let root: Root;
function Page({ view }: { view: TrackOpenViewInput | null }) {
  useTrackOpenView(view);
  return null;
}
const INCIDENT: TrackOpenViewInput = { type: 'INSIGHT', id: 'ins-1', label: 'Disk full' };

beforeEach(() => {
  useMingoContextStore.setState({ openView: null, recentViews: [] });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
});

describe('useTrackOpenView', () => {
  it('sets the open view with the page it is on, by path and id', () => {
    window.history.replaceState(null, '', '/incidents/details/?id=i-1&tab=timeline');
    act(() => root.render(<Page view={INCIDENT} />));
    expect(useMingoContextStore.getState().openView).toEqual({
      ...INCIDENT,
      description: undefined,
      page: { path: '/incidents/details', id: 'i-1' },
    });
  });

  it('rolls it into the recent views with its page when the page goes', () => {
    window.history.replaceState(null, '', '/incidents/details/?id=i-1');
    act(() => root.render(<Page view={INCIDENT} />));
    act(() => root.render(<Page view={null} />));
    const { openView, recentViews } = useMingoContextStore.getState();
    expect(openView).toBeNull();
    expect(recentViews).toMatchObject([
      { type: 'INSIGHT', id: 'ins-1', page: { path: '/incidents/details', id: 'i-1' } },
    ]);
  });
});
