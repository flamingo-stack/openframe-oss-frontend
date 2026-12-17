'use client';

import { type ColumnDef, type Row, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  installUpdatesTable_preview$data,
  installUpdatesTable_preview$key,
} from '@/__generated__/installUpdatesTable_preview.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { pluralize } from '@/lib/pluralize';
import type { InstallMode } from '../install-updates-modal';
import { ModalTable } from '../modal-table';
import { kbLabel } from '../os-update-presentation';
import { INSTALL_COPY } from './install-updates-copy';

const installUpdatesTableFragment = graphql`
  fragment installUpdatesTable_preview on OsUpdateInstallPreview {
    updates {
      identifier
      deviceCount
      osUpdate {
        displayName
        kbArticleIds
      }
    }
  }
`;

type PreviewUpdate = installUpdatesTable_preview$data['updates'][number];

function columns(mode: InstallMode): ColumnDef<PreviewUpdate>[] {
  return [
    {
      id: 'kb',
      header: 'KB',
      cell: ({ row }: { row: Row<PreviewUpdate> }) =>
        (row.original.osUpdate && kbLabel(row.original.osUpdate.kbArticleIds)) ?? EMPTY_VALUE,
      meta: { width: 'w-[120px]' },
    },
    {
      id: 'update',
      header: 'Update',
      cell: ({ row }: { row: Row<PreviewUpdate> }) => (
        <TruncateText>{row.original.osUpdate?.displayName ?? row.original.identifier}</TruncateText>
      ),
      meta: { width: 'flex-1 min-w-0' },
    },
    {
      id: 'devices',
      header: INSTALL_COPY[mode].devicesHeader,
      cell: ({ row }: { row: Row<PreviewUpdate> }) => pluralize(row.original.deviceCount, 'device'),
      meta: { width: 'w-[120px]' },
    },
  ];
}

const getRowId = (row: PreviewUpdate) => row.identifier;

/** The updates the command sends, the update on the most devices first. */
export function InstallUpdatesTable({
  preview,
  mode,
}: {
  preview: installUpdatesTable_preview$key;
  mode: InstallMode;
}) {
  const data = useFragment(installUpdatesTableFragment, preview);
  return <ModalTable rows={data.updates} columns={columns(mode)} getRowId={getRowId} pageSize={10} />;
}
