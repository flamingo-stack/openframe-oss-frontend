'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { folderChainCrumbsQuery as FolderChainCrumbsQueryType } from '@/__generated__/folderChainCrumbsQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { HeaderLevels, NO_LEVELS } from '@/app/components/shared/header-levels';
import { routes } from '@/lib/routes';
import { folderChain, readFlatFolders } from './folder-tree';

/**
 * Every folder of the knowledge base, unpaged: the folder picker's list (the same root field in the store), read here
 * to name a folder's ancestors. Moves and renames edit its records in place and new or deleted folders edit the list
 * (`knowledge-base-listings.ts`), so the chain follows them without a refetch.
 */
const folderChainCrumbsQuery = graphql`
  query folderChainCrumbsQuery {
    knowledgeBaseFolderTree {
      ...folderTree_folder
    }
  }
`;

/** One bar while the tree loads: how many levels there are is not known yet. */
const LOADING_CHAIN: readonly PageBreadcrumbParent[] = [{ label: '', href: routes.knowledgeBase.list, loading: true }];

interface KnowledgeBaseFolderCrumbsProps {
  /** The folder whose chain the header shows; null (the root) shows none. */
  folderId: string | null;
  /** Show the folder itself as the last level (an article's folder), or only the folders above it (a folder page). */
  includeFolder: boolean;
}

/**
 * The folders above a Knowledge Base page, for the page header's breadcrumbs (CU-17tkuw6e71m):
 * "Knowledge Base / Engineering / Runbooks / <page>". The tree loads apart from the page, so its title never waits
 * for it; a bar stands for the chain meanwhile, and a tree that fails to load leaves the levels out.
 */
export function KnowledgeBaseFolderCrumbs({ folderId, includeFolder }: KnowledgeBaseFolderCrumbsProps) {
  if (folderId === null) return null;
  return (
    // A tree that fails to load costs the header its levels, never the page; another folder reads it again.
    <ContentErrorBoundary
      label="KnowledgeBaseFolderCrumbs"
      resetKey={folderId}
      fallback={() => <HeaderLevels parents={NO_LEVELS} />}
    >
      <FolderChain folderId={folderId} includeFolder={includeFolder} />
    </ContentErrorBoundary>
  );
}

interface FolderChainProps {
  folderId: string;
  includeFolder: boolean;
}

/** Live and silent: the wait adds no element to the page and says nothing; the header's bar is its loading form. */
function FolderChain(props: FolderChainProps) {
  return (
    <LoadingSuspense live status={false}>
      <FolderChainReader {...props} />
    </LoadingSuspense>
  );
}

function FolderChainReader(props: FolderChainProps) {
  if (useLoadingScope()) return <HeaderLevels parents={LOADING_CHAIN} />;
  return <FolderChainLevels {...props} />;
}

function FolderChainLevels({ folderId, includeFolder }: FolderChainProps) {
  // The boundary's retry key: a reset reads the tree again instead of Relay's retained failure.
  const fetchKey = useRetryKey();
  const data = useLazyLoadQuery<FolderChainCrumbsQueryType>(
    folderChainCrumbsQuery,
    {},
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  const chain = folderChain(readFlatFolders(data.knowledgeBaseFolderTree), folderId);
  const levels = includeFolder ? chain : chain.slice(0, -1);
  return (
    <HeaderLevels
      parents={levels.map(folder => ({ label: folder.name, href: routes.knowledgeBase.folder(folder.id) }))}
    />
  );
}
