import { describe, expect, it, vi } from 'vitest';
import type { BlockListRow } from '../../utils/block-list-rows';
import { saveBlockList } from './save-block-list';

const A = { id: 'e1', value: 'a.com' };
const B = { id: 'e2', value: 'b.com' };
const STORED = [A, B];

/** A server that refuses the values named, and the calls it was sent, in order. */
function server(refused: readonly string[] = []) {
  const calls: string[] = [];
  return {
    calls,
    add: vi.fn(async (value: string) => {
      calls.push(`add ${value}`);
      return refused.includes(value) ? { error: 'Refused' } : { entry: { id: `new-${value}`, value } };
    }),
    remove: vi.fn(async (id: string) => {
      calls.push(`remove ${id}`);
      return {};
    }),
  };
}

describe('saveBlockList', () => {
  it('adds before it removes, and points each added row at its new entry', async () => {
    const { calls, add, remove } = server();
    const result = await saveBlockList(
      STORED,
      [
        { value: 'a.com', entry: A },
        { value: 'b2.com', entry: B },
      ],
      { add, remove },
    );
    expect(calls).toEqual(['add b2.com', 'remove e2']);
    expect(result).toEqual({
      stored: [
        { id: 'e1', value: 'a.com' },
        { id: 'new-b2.com', value: 'b2.com' },
      ],
      rows: [
        { value: 'a.com', entry: { id: 'e1', value: 'a.com' } },
        { value: 'b2.com', entry: { id: 'new-b2.com', value: 'b2.com' } },
      ],
      added: ['b2.com'],
      rowErrors: [],
      error: null,
    });
  });

  it('marks a refused addition on its row and goes on with the rest', async () => {
    const { add, remove } = server(['bad']);
    const result = await saveBlockList([], [{ value: 'bad' }, { value: 'ok.com' }], { add, remove });
    expect(result.rowErrors).toEqual([{ index: 0, value: 'bad', message: 'Refused' }]);
    expect(result.added).toEqual(['ok.com']);
    expect(result.rows).toEqual([{ value: 'bad' }, { value: 'ok.com', entry: { id: 'new-ok.com', value: 'ok.com' } }]);
    expect(result.stored).toEqual([{ id: 'new-ok.com', value: 'ok.com' }]);
  });

  it('stops at a removal that fails, keeping what was added and still stored', async () => {
    const { add } = server(['bad']);
    const remove = vi.fn(async (id: string) => (id === 'e2' ? { error: 'Gone wrong' } : {}));
    const result = await saveBlockList(STORED, [{ value: 'bad' }, { value: 'new.com' }], { add, remove });
    const added = { id: 'new-new.com', value: 'new.com' };
    expect(result).toEqual({
      stored: [B, added],
      rows: [{ value: 'bad' }, { value: 'new.com', entry: added }],
      added: ['new.com'],
      rowErrors: [{ index: 0, value: 'bad', message: 'Refused' }],
      error: 'Gone wrong',
    });
  });

  it('keeps the sender blocked when its new value is refused, until a later save replaces it (QA D11)', async () => {
    const first = server(['bad']);
    const kept: BlockListRow = { value: 'a.com', entry: A };
    const refused = await saveBlockList(STORED, [kept, { value: 'bad', entry: B }], first);
    expect(first.calls).toEqual(['add bad']);
    expect(refused).toEqual({
      stored: STORED,
      rows: [kept, { value: 'bad', entry: B }],
      added: [],
      rowErrors: [{ index: 1, value: 'bad', message: 'Refused' }],
      error: null,
    });

    const second = server();
    const saved = await saveBlockList(refused.stored, [kept, { value: 'good.com', entry: B }], second);
    expect(second.calls).toEqual(['add good.com', 'remove e2']);
    expect(saved.stored).toEqual([A, { id: 'new-good.com', value: 'good.com' }]);
  });

  it('removes only the entry whose new value was accepted', async () => {
    const { calls, add, remove } = server(['bad']);
    const result = await saveBlockList(
      STORED,
      [
        { value: 'bad', entry: A },
        { value: 'ok.com', entry: B },
      ],
      { add, remove },
    );
    expect(calls).toEqual(['add bad', 'add ok.com', 'remove e2']);
    expect(result.stored).toEqual([A, { id: 'new-ok.com', value: 'ok.com' }]);
  });

  it('sends nothing for two swapped rows or a change of letter case (QA MINOR 9)', async () => {
    const { calls, add, remove } = server();
    const swapped = await saveBlockList(
      STORED,
      [
        { value: 'B.com', entry: A },
        { value: 'a.com', entry: B },
      ],
      { add, remove },
    );
    expect(calls).toEqual([]);
    expect(swapped.rows).toEqual([
      { value: 'b.com', entry: B },
      { value: 'a.com', entry: A },
    ]);
  });

  it('keeps a stored xn-- domain blocked when it is retyped in its own letters in a new row', async () => {
    const { calls, add, remove } = server(['büro.de']);
    const stored = { id: 'e1', value: 'xn--bro-hoa.de' };
    const result = await saveBlockList([stored], [{ value: 'büro.de' }], { add, remove });
    expect(calls).toEqual([]);
    expect(result).toEqual({
      stored: [stored],
      rows: [{ value: stored.value, entry: stored }],
      added: [],
      rowErrors: [],
      error: null,
    });
  });

  it.each([
    ['a leading U+200E', '\u200ebob@spam.test'],
    ['a trailing U+200E', 'bob@spam.test\u200e'],
    ['a leading U+200B', '\u200bbob@spam.test'],
    ['a trailing U+202C', 'bob@spam.test\u202c'],
  ])('keeps a sender blocked when a new row holds it with %s', async (_name, value) => {
    const { calls, add, remove } = server([value]);
    const stored = { id: 'e1', value: 'bob@spam.test' };
    const result = await saveBlockList([stored], [{ value }], { add, remove });
    expect(calls).toEqual([]);
    expect(result.stored).toEqual([stored]);
    expect(result.rows).toEqual([{ value: stored.value, entry: stored }]);
    expect(result.rowErrors).toEqual([]);
  });

  it('leaves a refused row without an entry that another row now holds', async () => {
    const { calls, add, remove } = server(['bad']);
    const result = await saveBlockList(
      STORED,
      [
        { value: 'b.com', entry: A },
        { value: 'bad', entry: B },
      ],
      { add, remove },
    );
    expect(calls).toEqual(['add bad', 'remove e1']);
    expect(result.stored).toEqual([B]);
    expect(result.rows).toEqual([{ value: 'b.com', entry: B }, { value: 'bad' }]);
  });
});
