/**
 * Which record chips failed to read their record, and when each may try again.
 *
 * Relay keeps a failed `useLazyLoadQuery` in its query cache and throws the same error on every later mount with the
 * same query, variables and `fetchKey`, without asking the network again. So a chip whose read failed once stayed a
 * plain chip, and threw into its boundary on every remount, until the page was reloaded. A chip that failed reads
 * here with a new `fetchKey` (its failure count) once its wait is over: a new cache entry, so one new request. Errors
 * that never go away (a finding that is gone) must not be asked for on every remount, so each failure waits longer
 * than the one before, and after the last one the chip stays plain until the page is reloaded.
 *
 * Only a caught throw writes here (`RecordChipBoundary`): a chip that renders its fallback while it waits leaves its
 * entry as it is.
 */

/** How long a chip waits after its 1st, 2nd and 3rd failure; after one more it does not try again. */
export const RECORD_CHIP_RETRY_DELAYS_MS = [5_000, 30_000, 5 * 60_000] as const;

interface Failure {
  count: number;
  at: number;
}

const failures = new Map<string, Failure>();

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
  const count = failures.get(key)?.count ?? 0;
  if (count !== (fetchKey ?? 0)) return;
  failures.set(key, { count: count + 1, at: now });
}

export interface RecordChipRetry {
  /** Relay's `fetchKey`: undefined until the record's first failure, then its failure count. */
  fetchKey: number | undefined;
  /** The chip shows its fallback without a read: its wait is not over, or it has failed too often. */
  waiting: boolean;
}

/** Read once, when a chip mounts: whether it may read its record, and with which `fetchKey`. */
export function recordChipRetry(key: string, now: number = Date.now()): RecordChipRetry {
  const failure = failures.get(key);
  if (!failure) return { fetchKey: undefined, waiting: false };
  const delay = RECORD_CHIP_RETRY_DELAYS_MS[failure.count - 1];
  return { fetchKey: failure.count, waiting: delay === undefined || now - failure.at < delay };
}

/** Tests only: forget every failure. */
export function resetRecordChipFailures(): void {
  failures.clear();
}
