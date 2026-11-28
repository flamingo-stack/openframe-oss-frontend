/** First · Prev · Next over a list read whole: the page's rows from the offset in the URL, and when a cursor drops. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useClientPager, type UseClientPagerReturn } from './use-client-pager';

const state = vi.hoisted(() => ({
  variables: { first: 20, after: null, last: null, before: null } as {
    first: number | null;
    after: string | null;
    last: number | null;
    before: string | null;
  },
  cursor: null as string | null,
  dropCursor: vi.fn(),
  options: undefined as unknown,
}));

// The URL pager itself is the library's (its own tests cover the URL); here it only says which page to show.
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useCursorPager: (options: unknown) => {
    state.options = options;
    return {
      cursor: state.cursor,
      variables: state.variables,
      dropCursor: state.dropCursor,
      footerProps: (pageInfo: object) => ({ ...pageInfo, page: 2, rangeStart: 999 }),
    };
  },
}));

const ROWS = Array.from({ length: 45 }, (_, index) => `row-${index + 1}`);

let root: Root;
const seen = vi.fn<(value: UseClientPagerReturn<string>) => void>();
const latest = () => seen.mock.lastCall?.[0] as UseClientPagerReturn<string>;

function Probe({ rows }: { rows: string[] | undefined }) {
  seen(useClientPager(rows, { prefix: 'policies', pageSize: 20, resetOn: 'disk' }));
  return null;
}

function show(rows: string[] | undefined) {
  act(() => root.render(<Probe rows={rows} />));
}

function at(cursor: string | null, backward = false) {
  state.cursor = cursor;
  state.variables = backward
    ? { first: null, after: null, last: 20, before: cursor }
    : { first: 20, after: cursor, last: null, before: null };
}

describe('useClientPager', () => {
  beforeEach(() => {
    state.dropCursor.mockClear();
    at(null);
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => act(() => root.unmount()));

  it('pages back on its own: the rows are in memory, so Prev on a shared link needs no history', () => {
    show(ROWS);
    expect(state.options).toMatchObject({ prefix: 'policies', pageSize: 20, serverPrev: true, resetOn: 'disk' });
  });

  it('shows the first page with no cursor', () => {
    show(ROWS);
    expect(latest().pageRows).toEqual(ROWS.slice(0, 20));
    expect(latest().pager).toMatchObject({ hasNextPage: true, hasPreviousPage: false, endCursor: '20', rangeStart: 1 });
  });

  it('shows the page at the offset, with the range from the offset', () => {
    at('20');
    show(ROWS);
    expect(latest().pageRows).toEqual(ROWS.slice(20, 40));
    expect(latest().pager).toMatchObject({
      hasNextPage: true,
      hasPreviousPage: true,
      startCursor: '20',
      rangeStart: 21,
    });
  });

  it('answers a page read backward with the rows before the offset', () => {
    at('40', true);
    show(ROWS);
    expect(latest().pageRows).toEqual(ROWS.slice(20, 40));
  });

  it('ends on a short last page', () => {
    at('40');
    show(ROWS);
    expect(latest().pageRows).toEqual(ROWS.slice(40));
    expect(latest().pager?.hasNextPage).toBe(false);
  });

  it('keeps the cursor while the list is read or failed (a reload on page 3 lands on page 3)', () => {
    at('40');
    show(undefined);
    expect(latest().pager).toBeNull();
    expect(state.dropCursor).not.toHaveBeenCalled();
  });

  it('drops an offset that is not a number', () => {
    at('abc');
    show(ROWS);
    expect(state.dropCursor).toHaveBeenCalled();
  });

  it('drops an offset past the end of the list', () => {
    at('60');
    show(ROWS);
    expect(state.dropCursor).toHaveBeenCalled();
  });
});
