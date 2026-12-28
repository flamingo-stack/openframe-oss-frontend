import { CURSOR_PAGER_KEYS, prefixedParamName } from '@flamingo-stack/openframe-frontend-core/hooks';

/**
 * Every key a prefixed Logs page tab holds in the page's URL, its pager's included: what a tab switch drops. The tabs
 * share one query string, so each list's keys sit under its own prefix (`auditSearch`, `accessCustomer`, `accessCursor`).
 */
export function prefixedTabUrlKeys(prefix: string, schema: Readonly<Record<string, unknown>>): readonly string[] {
  return [...Object.keys(schema), ...CURSOR_PAGER_KEYS].map(key => prefixedParamName(prefix, key));
}
