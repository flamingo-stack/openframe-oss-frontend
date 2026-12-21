'use client';

import { DataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateNameCell_osUpdate$key } from '@/__generated__/osUpdateNameCell_osUpdate.graphql';
import { editionsLabel } from '../shared/os-update-presentation';

const osUpdateNameCellFragment = graphql`
  fragment osUpdateNameCell_osUpdate on OsUpdate {
    displayName
    identifier
    osProductNames
  }
`;

/**
 * UPDATE column: the update's name, else the id the OS gives it, and the editions it is for under it. Microsoft ships
 * one package per edition, so two rows can share a name and a KB: the edition is what tells them apart.
 */
export function OsUpdateNameCell({ osUpdate }: { osUpdate: osUpdateNameCell_osUpdate$key }) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws both lines as bars. Loaded, an
  // update no device has named its edition for yet draws the name alone.
  const data = useFragment(osUpdateNameCellFragment, useLoadingScope() ? null : osUpdate);
  if (!data) return <DataTable.Cell text="" secondary="" />;
  return (
    <DataTable.Cell
      text={data.displayName ?? data.identifier}
      secondary={editionsLabel(data.osProductNames) ?? undefined}
    />
  );
}
