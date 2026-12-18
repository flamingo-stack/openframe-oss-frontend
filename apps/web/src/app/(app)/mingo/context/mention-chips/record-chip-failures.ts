/**
 * Which record chips failed to read their record, and when each may try again.
 *
 * Relay keeps a failed `useLazyLoadQuery` in its query cache and throws the same error on every later mount with the
 * same query, variables and `fetchKey`, without asking the network again. So a chip whose read failed once stayed a
 * plain chip, and threw into its boundary on every remount, until the page was reloaded. A chip that failed reads
 * here with a new `fetchKey` once its wait is over: a new cache entry, so one new request. Errors that never go away
 * (a finding that is gone) must not be asked for on every remount, so each failure in a row waits longer than the one
 * before, and after the last one the chip stays plain until the page is reloaded.
 *
 * A read that succeeds ends the row (`recordChipRead`): the next failure waits the first wait again. Its `fetchKey`
 * still only grows, since Relay keeps every failed key's error.
 *
 * Only a caught throw writes a failure here (`RecordChipBoundary`): a chip that renders its fallback while it waits
 * leaves its entry as it is.
 */

/** How long a chip waits after its 1st, 2nd and 3rd failure in a row; after one more it does not try again. */
export const RECORD_CHIP_RETRY_DELAYS_MS = [5_000, 30_000, 5 * 60_000] as const;

interface Entry {
  /** The `fetchKey` the record is read with now: one more for every failed read, never reset. */
  fetchKey: number;
  /** Failed reads since the record's last read that succeeded. */
  failures: number;
  /** When the last of them failed. */
  at: number;
}

const entries = new Map<string, Entry>();

/** One entry per record: chips of the same kind and id share it, and a read of one is a read of the other. */
export function recordChipKey(kind: string, id: string): string {
  return `${kind}:${id}`;
}

/**
 * A failed read of the record, made with `fetchKey`. Chips of one record that mount together share one read (Relay
 * asks once for one query, variables and `fetchKey`), and each one's boundary catches its error: the failure counts
 * once, for the first of them, or a record mentioned four times would stop trying after one failed read.
 */
export function recordChipFailure(key: string, fetchKey: number | undefined, now: number = Date.now()): void {
  const entry = entries.get(key);
  const current = entry?.fetchKey ?? 0;
  if (current !== (fetchKey ?? 0)) return;
  entries.set(key, { fetchKey: current + 1, failures: (entry?.failures ?? 0) + 1, at: now });
}

/**
 * A read of the record, made with `fetchKey`, that rendered: the row of failures ends, and the next failure waits the
 * first wait. A read made with an older `fetchKey` than the entry's says nothing about the current one.
 */
export function recordChipRead(key: string, fetchKey: number | undefined): void {
  const entry = entries.get(key);
  if (!entry || entry.fetchKey !== (fetchKey ?? 0) || entry.failures === 0) return;
  entries.set(key, { ...entry, failures: 0 });
}

export interface RecordChipRetry {
  /** Relay's `fetchKey`: undefined until the record's first failure, then one more for each failure. */
  fetchKey: number | undefined;
  /** The chip shows its fallback without a read: its wait is not over, or it has failed too often in a row. */
  waiting: boolean;
}

/** Read once, when a chip mounts: whether it may read its record, and with which `fetchKey`. */
export function recordChipRetry(key: string, now: number = Date.now()): RecordChipRetry {
  const entry = entries.get(key);
  if (!entry) return { fetchKey: undefined, waiting: false };
  if (entry.failures === 0) return { fetchKey: entry.fetchKey, waiting: false };
  const delay = RECORD_CHIP_RETRY_DELAYS_MS[entry.failures - 1];
  return { fetchKey: entry.fetchKey, waiting: delay === undefined || now - entry.at < delay };
}

/** Tests only: forget every failure. */
export function resetRecordChipFailures(): void {
  entries.clear();
}
