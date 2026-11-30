'use client';

import {
  type CursorPageInfo,
  type CursorPagerFooterProps,
  useCursorPager,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect } from 'react';

interface UseClientPagerOptions {
  /** The list's URL prefix (its search and refresh keys carry the same one). */
  prefix?: string;
  pageSize: number;
  /** Content key of what the rows depend on (the search, the filters): a change shows page 1. */
  resetOn?: string;
}

export interface UseClientPagerReturn<T> {
  /** The rows of the page on screen. */
  pageRows: T[];
  /** `LiveTable`'s `pager` / the lib views' `metaRow.pager`; `null` while there are no rows to page yet. */
  pager: CursorPagerFooterProps | null;
}

/** An offset in the URL as the pager carries it: a non-negative integer, or nothing usable. */
function readOffset(cursor: string | null): number | null {
  if (cursor === null) return 0;
  return /^\d+$/.test(cursor) ? Number(cursor) : null;
}

/**
 * First · Prev · Next over a list read whole (a Fleet REST list): the same URL pager as the server-paged tables, with
 * the page's offset as its cursor (`?<prefix>Cursor=40&<prefix>Page=3`). Back pages back through history, and Prev on
 * a shared link is answered here, by slicing the rows before the offset (the rows are in memory: `serverPrev`).
 *
 * `rows` is `undefined` while the list is read or after it failed: the cursor is kept then (a reload or Retry lands on
 * the same page). An offset that is not a number, or past the end of a list that has rows, drops to page 1.
 */
export function useClientPager<T>(
  rows: readonly T[] | undefined,
  { prefix, pageSize, resetOn }: UseClientPagerOptions,
): UseClientPagerReturn<T> {
  const pager = useCursorPager({ prefix, pageSize, serverPrev: true, resetOn });
  const { variables, dropCursor } = pager;

  // Forward: the offset is the cursor. Back (a shared link's Prev): the page before the offset.
  const anchor = readOffset(variables.after ?? variables.before ?? null);
  const backward = variables.before !== null && variables.before !== undefined;
  const start = anchor === null ? 0 : backward ? Math.max(0, anchor - pageSize) : anchor;

  const total = rows?.length ?? 0;
  const stale = rows !== undefined && pager.cursor !== null && (anchor === null || (total > 0 && start >= total));
  useEffect(() => {
    if (stale) dropCursor();
  }, [stale, dropCursor]);

  if (rows === undefined) return { pageRows: [], pager: null };

  const pageRows = rows.slice(start, start + pageSize);
  const pageInfo: CursorPageInfo = {
    hasNextPage: start + pageSize < total,
    hasPreviousPage: start > 0,
    startCursor: String(start),
    endCursor: String(start + pageSize),
  };
  // The range is the offset's, not the URL's display index (which an old or hand-made link may lack).
  return { pageRows, pager: { ...pager.footerProps(pageInfo), rangeStart: start + 1 } };
}
