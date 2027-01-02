'use client';

import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { folderTitle_folder$key } from '@/__generated__/folderTitle_folder.graphql';
import { NO_LEVELS } from '@/app/components/shared/header-levels';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { DeleteFolderModal } from '../dialogs/delete-folder-modal';
import { MoveToFolderModal } from '../dialogs/move-to-folder-modal';
import { RenameFolderModal } from '../dialogs/rename-folder-modal';
import { type FolderDialogKind, folderMenuGroups } from './folder-menu';
import { KnowledgeBaseListTitle } from './knowledge-base-list-title';

const folderTitleFragment = graphql`
  fragment folderTitle_folder on KnowledgeBaseItem {
    name
    parentId
    ...renameFolderModal_folder
    ...moveToFolderModal_item
    ...deleteFolderModal_folder
  }
`;

interface FolderTitleProps {
  folder: folderTitle_folder$key;
  actions: PageActionButton[];
}

/**
 * The title row of a folder's page: its name and the folder's own menu. Deleting
 * the folder returns to the page before it, or to the level above.
 */
export function FolderTitle({ folder, actions }: FolderTitleProps) {
  const data = useFragment(folderTitleFragment, folder);
  const parentUrl = data.parentId ? routes.knowledgeBase.folder(data.parentId) : routes.knowledgeBase.list;
  const leave = useLeavePage(parentUrl);
  const [dialog, setDialog] = useState<FolderDialogKind | null>(null);
  const closeDialog = () => setDialog(null);
  const manageKnowledgeBase = usePermissionRequirement('KNOWLEDGE_BASE_MANAGE');

  return (
    <>
      <KnowledgeBaseListTitle
        title={data.name}
        breadcrumbs={NO_LEVELS}
        actions={actions}
        menuActions={folderMenuGroups(setDialog, manageKnowledgeBase)}
      />
      <RenameFolderModal folder={data} isOpen={dialog === 'rename'} onClose={closeDialog} />
      <MoveToFolderModal item={data} isOpen={dialog === 'move'} onClose={closeDialog} />
      <DeleteFolderModal folder={data} isOpen={dialog === 'delete'} onClose={closeDialog} onDeleted={leave} />
    </>
  );
}
