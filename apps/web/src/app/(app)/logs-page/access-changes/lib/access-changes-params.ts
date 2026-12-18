import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { prefixedTabUrlKeys } from '../../utils/tab-url-keys';

/**
 * The Access changes tab's keys in the Logs page's URL: under `access`, as the Audit log's are under `audit`, since the
 * tabs share one query string (`accessCustomer`, `accessCursor`, `accessPage`, `accessRefresh`).
 */
export const ACCESS_CHANGES_PARAM_PREFIX = 'access';

export const ACCESS_CHANGES_PAGE_SIZE = 20;

/**
 * The one filter: a customer (`accessChanges(organizationId)`). The API takes one customer and has no filter by action,
 * actor or date in phase 1 (CONTRACT.md 0.12 §1).
 */
export const ACCESS_CHANGES_PARAM_SCHEMA = defineParamSchema({
  customer: { type: 'string', default: '' },
});

/** Every Access changes key as it sits in the URL, the pager's included: what a tab switch drops. */
export const ACCESS_CHANGES_URL_KEYS = prefixedTabUrlKeys(ACCESS_CHANGES_PARAM_PREFIX, ACCESS_CHANGES_PARAM_SCHEMA);
