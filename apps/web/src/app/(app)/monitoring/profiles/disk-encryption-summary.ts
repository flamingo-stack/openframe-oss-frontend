import { graphql, readInlineData } from 'react-relay';
import type { diskEncryptionSummary_counts$key } from '@/__generated__/diskEncryptionSummary_counts.graphql';
import type { DiskEncryptionCounts } from './disk-encryption-contract';

/** What the page, the list's row and a save of the customers read of `windowsDiskEncryption`. */
export const diskEncryptionSummaryFragment = graphql`
  fragment diskEncryptionSummary_counts on WindowsDiskEncryption @inline {
    organizationIds
    encrypted
    encrypting
    verifying
    pending
    failed
  }
`;

export function toDiskEncryptionCounts(ref: diskEncryptionSummary_counts$key): DiskEncryptionCounts {
  const { organizationIds, encrypted, encrypting, verifying, pending, failed } = readInlineData(
    diskEncryptionSummaryFragment,
    ref,
  );
  return { organizationIds, encrypted, encrypting, verifying, pending, failed };
}
