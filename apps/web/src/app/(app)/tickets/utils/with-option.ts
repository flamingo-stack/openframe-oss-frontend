/**
 * Pins one option into a fetched list. An Autocomplete renders the raw id for a
 * value its `options` lack, and every list of the ticket form is a single page — the
 * first 50 customers for an empty search, the customer's first 50 devices, the first
 * 100 users — so the ticket's own customer/device/assignee, and whatever the user
 * just picked through a search that has since reset, are only in the list if
 * this puts them there.
 */
export function withOption<T extends { value: string }>(options: T[], extra: T | null): T[] {
  if (!extra || options.some(o => o.value === extra.value)) return options;
  return [extra, ...options];
}
