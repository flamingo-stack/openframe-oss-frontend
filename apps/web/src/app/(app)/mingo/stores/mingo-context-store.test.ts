import { beforeEach, describe, expect, it } from 'vitest';
import { useMingoContextStore } from './mingo-context-store';

const KEY = 'mingo-context-store';
const DEVICE = { type: 'DEVICE', id: 'm-1', label: 'MacBook-Pro-14' };

async function rehydrateFrom(version: number) {
  localStorage.setItem(KEY, JSON.stringify({ state: { recentViews: [DEVICE] }, version }));
  await useMingoContextStore.persist.rehydrate();
  return useMingoContextStore.getState().recentViews;
}

/**
 * The persisted recent views ride out on every Mingo message, and a rollback runs the bundle before this one on what
 * this one stored: a list it knows is kept, one from a newer bundle is dropped rather than read.
 */
describe('mingo context store persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    useMingoContextStore.setState({ openView: null, recentViews: [] });
  });

  it('keeps a list stored before the MDM profile kind, and one before the audit event kind', async () => {
    expect(await rehydrateFrom(0)).toEqual([DEVICE]);
    expect(await rehydrateFrom(1)).toEqual([DEVICE]);
  });

  it('keeps a list of its own version', async () => {
    expect(await rehydrateFrom(2)).toEqual([DEVICE]);
  });

  it('drops a list a newer bundle stored', async () => {
    expect(await rehydrateFrom(3)).toEqual([]);
  });
});
