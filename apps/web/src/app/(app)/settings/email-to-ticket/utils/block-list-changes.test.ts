import { describe, expect, it } from 'vitest';
import { blockListChanges } from './block-list-changes';

const STORED = [
  { id: 'e1', value: 'a.com' },
  { id: 'e2', value: 'b.com' },
  { id: 'e3', value: 'c.com' },
];

describe('blockListChanges', () => {
  it('keeps an unchanged row, removes a dropped one, swaps an edited one and adds a new one', () => {
    const changes = blockListChanges(STORED, [
      { value: ' a.com ', entry: STORED[0] },
      { value: 'z.com', entry: STORED[2] },
      { value: '' },
      { value: 'new@x.com' },
    ]);
    expect(changes.remove.map(entry => entry.id)).toEqual(['e2', 'e3']);
    expect(changes.add).toEqual([
      { index: 1, value: 'z.com', replaces: STORED[2] },
      { index: 3, value: 'new@x.com' },
    ]);
  });

  it('changes nothing when the rows are the stored list', () => {
    const rows = STORED.map(entry => ({ value: entry.value, entry }));
    expect(blockListChanges(STORED, rows)).toEqual({ remove: [], add: [] });
  });

  it('changes nothing when a row is retyped in another letter case (QA MINOR 9)', () => {
    const rows = STORED.map(entry => ({ value: entry.value, entry }));
    expect(blockListChanges(STORED, [{ value: ' A.Com ', entry: STORED[0] }, ...rows.slice(1)])).toEqual({
      remove: [],
      add: [],
    });
  });

  it('keeps the entry of a trashed row whose value another row was edited into, and removes only the edited one', () => {
    expect(
      blockListChanges(STORED, [
        { value: 'b.com', entry: STORED[0] },
        { value: 'c.com', entry: STORED[2] },
      ]),
    ).toEqual({ remove: [STORED[0]], add: [] });
  });

  it('names no replaced entry once it is no longer stored, or while another row keeps its value', () => {
    const gone = { id: 'e9', value: 'gone.com' };
    expect(
      blockListChanges(STORED, [
        { value: 'x.com', entry: gone },
        { value: 'b.com', entry: STORED[0] },
        { value: 'y.com', entry: STORED[1] },
        { value: 'c.com', entry: STORED[2] },
      ]),
    ).toEqual({
      remove: [STORED[0]],
      add: [
        { index: 0, value: 'x.com' },
        { index: 2, value: 'y.com' },
      ],
    });
  });
});
