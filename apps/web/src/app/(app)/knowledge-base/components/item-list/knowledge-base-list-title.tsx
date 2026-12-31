'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import type { ActionsMenuGroup, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface KnowledgeBaseListTitleProps {
  /** The root's name, or a folder's. In a loading scope a read name arrives as '' and is drawn as a bar. */
  title: string;
  /** A folder's page, under the root's: it has breadcrumbs. */
  isFolder?: boolean;
  /** Archive, New Folder, Add Article — they hang on the route, not on the folder. */
  actions: PageActionButton[];
  /** What can be done to the folder the page shows. */
  menuActions?: ActionsMenuGroup[];
}

/** The title row of a knowledge base listing — the root's or a folder's. */
export function KnowledgeBaseListTitle({ title, isFolder, actions, menuActions }: KnowledgeBaseListTitleProps) {
  return (
    <TitleBlock
      title={title}
      breadcrumbs={isFolder ? [] : undefined}
      actions={actions}
      actionsVariant="menu-primary"
      menuActions={menuActions}
    />
  );
}
