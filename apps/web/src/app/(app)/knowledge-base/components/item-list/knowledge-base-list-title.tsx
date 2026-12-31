'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ActionsMenuGroup, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface KnowledgeBaseListTitleProps {
  /** The root's name, or a folder's. In a loading scope a read name arrives as '' and is drawn as a bar. */
  title: string;
  /** A folder's page sits under the root's; the root has none. Its folders come from where they are read (`FolderChainCrumbs`). */
  breadcrumbs?: readonly PageBreadcrumbParent[];
  /** Archive, New Folder, Add Article — they hang on the route, not on the folder. */
  actions: PageActionButton[];
  /** What can be done to the folder the page shows. */
  menuActions?: ActionsMenuGroup[];
}

/** The title row of a knowledge base listing — the root's or a folder's. */
export function KnowledgeBaseListTitle({ title, breadcrumbs, actions, menuActions }: KnowledgeBaseListTitleProps) {
  return (
    <TitleBlock
      title={title}
      breadcrumbs={breadcrumbs}
      actions={actions}
      actionsVariant="menu-primary"
      menuActions={menuActions}
    />
  );
}
