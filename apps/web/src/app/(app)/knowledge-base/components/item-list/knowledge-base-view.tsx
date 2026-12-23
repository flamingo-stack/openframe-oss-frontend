'use client';

import { BoxArchiveIcon, PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type {
  ActionRequirement,
  PageActionButton,
  SplitButtonIconAction,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { NewFolderModal } from '../dialogs/new-folder-modal';
import { KnowledgeBaseFolderCrumbs } from '../shared/folder-chain-crumbs';
import { ROOT_FOLDER } from '../shared/folder-tree';
import { KNOWLEDGE_BASE_PAGE_SIZE } from '../shared/knowledge-base-item-columns';
import { KnowledgeBaseSearchToolbar } from '../shared/knowledge-base-search-toolbar';
import { useTagSearchState } from '../shared/use-tag-search-state';
import { KnowledgeBaseFolderTitle } from './knowledge-base-folder-title';
import { KnowledgeBaseItemsTable } from './knowledge-base-items-table';
import { KnowledgeBaseListTitle } from './knowledge-base-list-title';

const ICON_CLASS = 'size-[var(--icon-size-icon-size)]';

/**
 * The header buttons. They depend on the route alone, so they are real from the
 * first paint — while a folder's name is still loading too. New Folder and Add
 * Article need Manage on the knowledge base (`requires`, RBAC); the Archive link
 * is a read.
 */
export function pageActions(
  folderId: string | null,
  onNewFolder: () => void,
  emphasizeAddArticle: boolean,
  generateWithAi: SplitButtonIconAction,
  requires: ActionRequirement,
) {
  const actions: PageActionButton[] = [
    {
      label: 'New Folder',
      onClick: onNewFolder,
      icon: <PlusCircleIcon size={24} className={`${ICON_CLASS} text-ods-text-secondary`} />,
      variant: 'outline',
      requires,
    },
    {
      label: 'Add Article',
      href: folderId ? routes.knowledgeBase.new({ folderId }) : routes.knowledgeBase.new(),
      icon: (
        <PlusCircleIcon
          size={24}
          className={`${ICON_CLASS} ${emphasizeAddArticle ? 'text-ods-text-on-accent' : 'text-ods-text-secondary'}`}
        />
      ),
      variant: emphasizeAddArticle ? 'accent' : 'outline',
      iconAction: generateWithAi,
      requires,
    },
  ];
  // The archive is one list for the whole knowledge base, so only the root links to it.
  if (folderId === null) {
    actions.unshift({
      label: 'Archive',
      href: routes.knowledgeBase.archive,
      icon: <BoxArchiveIcon className={`${ICON_CLASS} text-ods-text-secondary`} />,
      variant: 'outline',
    });
  }
  return actions;
}

interface KnowledgeBaseViewProps {
  /** The folder listed; null is the root. */
  folderId: string | null;
}

/**
 * `/knowledge-base` and `/knowledge-base/folders`: one level of the knowledge
 * base. Owns the URL state (search + tags, and the pager beside them: a top-level
 * page, so no prefix), the sticky toolbar and the New Folder dialog; the rows
 * suspend below it. A change to the search or the tags drops the cursor in the
 * same URL write (`useTagSearchState`); another folder is another URL, with no
 * cursor (and the folder page remounts the view per folder).
 *
 * Not `PageLayout`: a folder's title is the folder record, so only the island
 * that reads it waits (canon `software-detail-view`).
 */
export function KnowledgeBaseView({ folderId }: KnowledgeBaseViewProps) {
  const filters = useTagSearchState();
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [isEmpty, setIsEmpty] = useState(false);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  const pager = useCursorPager({
    pageSize: KNOWLEDGE_BASE_PAGE_SIZE,
    ...PAGED_LISTS.knowledgeBaseItems,
    resetOn: JSON.stringify({ folderId, search: filters.urlSearch, tagIds: filters.tagIds }),
  });

  // Search, tags and the page are deferred together, so `isPending` covers all three. The query reads the search
  // from the URL, the write that drops the cursor.
  const {
    deferredFilters: deferredTagIds,
    deferredSearch,
    deferredPage,
    isPending,
  } = useDeferredQuery(filters.tagIds, filters.urlSearch, pager.variables);

  // An empty level accents Add Article: it is the one thing there is to do.
  const manageKnowledgeBase = usePermissionRequirement('KNOWLEDGE_BASE_MANAGE');
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_KB_ARTICLE, manageKnowledgeBase);
  const actions = pageActions(folderId, () => setIsNewFolderOpen(true), isEmpty, generateWithAi, manageKnowledgeBase);

  const rows = (
    <KnowledgeBaseItemsTable
      listing={{ parentId: folderId, search: deferredSearch, tagIds: deferredTagIds }}
      isPending={isPending}
      onEmptyChange={setIsEmpty}
      stickyHeaderOffset={stickyHeaderOffset}
      pager={pager}
      pageVariables={deferredPage}
    />
  );

  return (
    <div className="flex w-full flex-col">
      {folderId === null ? (
        <KnowledgeBaseListTitle title={ROOT_FOLDER.name} actions={actions} />
      ) : (
        <>
          {/* The folder's name is read: the title places its own boundary and draws its loading form there. */}
          <KnowledgeBaseFolderTitle folderId={folderId} actions={actions} />
          {/* The folders above it, for the header's breadcrumbs (CU-17tkuw6e71m). */}
          <KnowledgeBaseFolderCrumbs folderId={folderId} includeFolder={false} />
        </>
      )}

      <div className="flex flex-col" style={containerStyle}>
        {/* Nothing on the level at all: the empty state stands alone, with nothing to search. */}
        {!isEmpty && (
          <KnowledgeBaseSearchToolbar
            toolbarRef={toolbarRef}
            placeholder="Search for Articles"
            parentId={folderId}
            filters={filters}
          />
        )}

        {/* The rows: the table places its own boundary and, before they answer, draws its own loading state. */}
        {rows}
      </div>

      <NewFolderModal isOpen={isNewFolderOpen} onClose={() => setIsNewFolderOpen(false)} parentId={folderId} />
    </div>
  );
}
