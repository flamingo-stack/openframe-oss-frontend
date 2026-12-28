/** Every customer, or the raw `organizationId`s of a limited person's. */
export type CustomerAccess = 'every' | ReadonlySet<string>;

/** Whether a person's customers shrank (something they saw is no longer theirs) or only grew; `null` when the same. */
export function customerAccessChange(before: CustomerAccess, after: CustomerAccess): 'lost' | 'gained' | null {
  if (before === after) return null;
  if (after === 'every') return 'gained';
  if (before === 'every') return 'lost';
  if ([...before].some(id => !after.has(id))) return 'lost';
  return after.size > before.size ? 'gained' : null;
}

/** The customers of a limited person's last visit in this browser: ids only. Nobody else has the key. */
const SEEN_CUSTOMERS_KEY = 'customer-scope-seen';

export function readSeenCustomers(): ReadonlySet<string> | null {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(SEEN_CUSTOMERS_KEY) ?? 'null');
    return Array.isArray(stored) ? new Set(stored.filter(id => typeof id === 'string')) : null;
  } catch {
    // Unreadable, or no storage (a private window): as on a first visit.
    return null;
  }
}

export function writeSeenCustomers(access: CustomerAccess): void {
  try {
    if (access === 'every') window.localStorage.removeItem(SEEN_CUSTOMERS_KEY);
    else window.localStorage.setItem(SEEN_CUSTOMERS_KEY, JSON.stringify([...access]));
  } catch {
    // No storage: the next visit reads as a first one.
  }
}
