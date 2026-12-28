import { graphql, readInlineData } from 'react-relay';
import type { mdmTabBannerFields_machine$key } from '@/__generated__/mdmTabBannerFields_machine.graphql';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import type { Instant } from '@/lib/graphql-scalars';
import type { MdmBannerSource } from './mdm-tab-banner';

/**
 * What the MDM tab's banner reads, and the check-in the tab dates beside it. Its query spreads it, and so do the page's
 * own read of the MDM state and the Lock and Wipe answers: a lock or wipe sent from the banner's Try Again (or the
 * device menu) replaces the one the banner shows, without asking again.
 */
export const mdmTabBannerFieldsFragment = graphql`
  fragment mdmTabBannerFields_machine on Machine @inline {
    machineId
    mdm {
      status
      enrollmentError
      lastCheckInAt
      actions {
        action
        available
      }
      lock {
        state
        requestedAt
        lockedAt
        failedAt
        error
        requestedByUser {
          ...userSummaryFields_user
        }
      }
      wipe {
        state
        requestedAt
        wipedAt
        failedAt
        error
        requestedByUser {
          ...userSummaryFields_user
        }
      }
    }
  }
`;

/**
 * The device's machineId with its banner source and last check-in; the source is null for a device with no MDM record,
 * or one only the tab's own query has filled, which asks for no actions.
 */
export function readMdmTabBanner(ref: mdmTabBannerFields_machine$key): {
  machineId: string;
  lastCheckInAt: Instant | null;
  source: MdmBannerSource | null;
} {
  const { machineId, mdm } = readInlineData(mdmTabBannerFieldsFragment, ref);
  if (!mdm?.actions) return { machineId, lastCheckInAt: null, source: null };
  const { lock, wipe } = mdm;
  // Field by field: relay/unused-fields counts a field as read only where this file names it.
  return {
    machineId,
    lastCheckInAt: mdm.lastCheckInAt ?? null,
    source: {
      status: mdm.status,
      enrollmentError: mdm.enrollmentError ?? null,
      available: new Set(mdm.actions.filter(({ available }) => available).map(({ action }) => action)),
      lock: lock
        ? {
            state: lock.state,
            requestedAt: lock.requestedAt,
            lockedAt: lock.lockedAt ?? null,
            failedAt: lock.failedAt ?? null,
            error: lock.error ?? null,
            requestedBy: lock.requestedByUser ? toUserSummary(lock.requestedByUser).name : null,
          }
        : null,
      wipe: wipe
        ? {
            state: wipe.state,
            requestedAt: wipe.requestedAt,
            wipedAt: wipe.wipedAt ?? null,
            failedAt: wipe.failedAt ?? null,
            error: wipe.error ?? null,
            requestedBy: wipe.requestedByUser ? toUserSummary(wipe.requestedByUser).name : null,
          }
        : null,
    },
  };
}
