'use client';

import { graphql } from 'react-relay';
import type { useDiskEncryptionListRowQuery as UseDiskEncryptionListRowQueryType } from '@/__generated__/useDiskEncryptionListRowQuery.graphql';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { diskEncryptionListRow, type ProfileListEntry } from './disk-encryption-contract';
import { toDiskEncryptionCounts } from './disk-encryption-summary';

const useDiskEncryptionListRowQuery = graphql`
  query useDiskEncryptionListRowQuery($list: Boolean!) {
    windowsDiskEncryption @include(if: $list) {
      ...diskEncryptionSummary_counts
    }
  }
`;

/**
 * The built-in Disk encryption profile as a row of the profiles list while Windows MDM is on (`windows-mdm`): its own
 * operation, never the list's. Asked on every visit, as the list is. Null until it is read, and with the flag off.
 */
export function useDiskEncryptionListRow(): ProfileListEntry | null {
  const gate = useWindowsMdmGate();
  const { data } = useNonSuspendingQuery<UseDiskEncryptionListRowQueryType>(
    useDiskEncryptionListRowQuery,
    { list: true },
    gate === 'on',
    'network-only',
  );
  const summary = data.windowsDiskEncryption;
  return gate === 'on' && summary ? diskEncryptionListRow(toDiskEncryptionCounts(summary)) : null;
}
