import { graphql, readInlineData } from 'react-relay';
import type { mdmTabBannerFields_machine$key } from '@/__generated__/mdmTabBannerFields_machine.graphql';
import type { MdmBannerSource, MdmBannerTechnician } from './mdm-tab-banner';

/**
 * What the MDM tab's banner reads. Its query spreads it, and so do the Lock and Wipe answers: a lock or wipe sent
 * from the banner's Try Again (or the device menu) replaces the one the banner shows, without asking again.
 */
export const mdmTabBannerFieldsFragment = graphql`
  fragment mdmTabBannerFields_machine on Machine @inline {
    machineId
    mdm {
      status
      enrollmentError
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
          firstName
          lastName
          email
        }
      }
      wipe {
        state
        requestedAt
        wipedAt
        failedAt
        error
        requestedByUser {
          firstName
          lastName
          email
        }
      }
    }
  }
`;

function technician(
  user: { firstName?: string | null; lastName?: string | null; email: string } | null | undefined,
): MdmBannerTechnician | null {
  return user ? { firstName: user.firstName ?? null, lastName: user.lastName ?? null, email: user.email } : null;
}

/** The device's machineId with its banner source; the source is null for a device with no MDM record. */
export function readMdmTabBanner(ref: mdmTabBannerFields_machine$key): {
  machineId: string;
  source: MdmBannerSource | null;
} {
  const { machineId, mdm } = readInlineData(mdmTabBannerFieldsFragment, ref);
  if (!mdm) return { machineId, source: null };
  const { lock, wipe } = mdm;
  // Field by field: relay/unused-fields counts a field as read only where this file names it.
  return {
    machineId,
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
            requestedBy: technician(lock.requestedByUser),
          }
        : null,
      wipe: wipe
        ? {
            state: wipe.state,
            requestedAt: wipe.requestedAt,
            wipedAt: wipe.wipedAt ?? null,
            failedAt: wipe.failedAt ?? null,
            error: wipe.error ?? null,
            requestedBy: technician(wipe.requestedByUser),
          }
        : null,
    },
  };
}
