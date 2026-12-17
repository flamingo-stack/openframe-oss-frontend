'use client';

import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateNameCell_osUpdate$key } from '@/__generated__/osUpdateNameCell_osUpdate.graphql';

const osUpdateNameCellFragment = graphql`
  fragment osUpdateNameCell_osUpdate on OsUpdate {
    displayName
    identifier
  }
`;

/** UPDATE column: the update's name, else the id the OS gives it. */
export function OsUpdateNameCell({ osUpdate }: { osUpdate: osUpdateNameCell_osUpdate$key }) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws the name as a bar.
  const data = useFragment(osUpdateNameCellFragment, useLoadingScope() ? null : osUpdate);
  return <TruncateText>{data ? (data.displayName ?? data.identifier) : ''}</TruncateText>;
}
