'use client';

import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { articleDetailContentQuery as ArticleDetailContentQueryType } from '@/__generated__/articleDetailContentQuery.graphql';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useRetryKey } from '@/app/components/shared';
import { KnowledgeBaseItemType } from '@/generated/schema-enums';
import { decodeGlobalId } from '@/lib/relay-id';
import { KnowledgeBaseFolderCrumbs } from '../shared/folder-chain-crumbs';
import { ArticleDetail } from './article-detail';

/** `knowledgeBaseItem(id:)` is nullable: an unknown id resolves to null rather than throwing. */
const articleDetailContentQuery = graphql`
  query articleDetailContentQuery($id: ID!) {
    knowledgeBaseItem(id: $id) {
      type
      # What the page reports to Mingo as the open view.
      name
      # Its folder, for the header's breadcrumbs (CU-17tkuw6e71m).
      parentId
      ...articleDetail_article
    }
  }
`;

/**
 * Everything on the article page that waits for the article, with its own boundary: in its scope the reader draws the
 * page with no article, each part its own loading state, and does not fetch.
 */
export function ArticleDetailContent(props: { articleId: string }) {
  return (
    <LoadingSuspense live label="Loading article">
      <ArticleDetailContentReader {...props} />
    </LoadingSuspense>
  );
}

function ArticleDetailContentReader({ articleId }: { articleId: string }) {
  if (useLoadingScope()) {
    return <ArticleDetail article={null} />;
  }
  return <ArticleDetailContentQuery articleId={articleId} />;
}

function ArticleDetailContentQuery({ articleId }: { articleId: string }) {
  const retryKey = useRetryKey();
  const { knowledgeBaseItem: item } = useLazyLoadQuery<ArticleDetailContentQueryType>(
    articleDetailContentQuery,
    { id: articleId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const article = item?.type === KnowledgeBaseItemType.ARTICLE ? item : null;

  // Registers the open article as the Mingo "open view". Mingo carries the RAW
  // database id — the route's is the Relay global id — and re-encodes it for
  // its own lookup.
  const articleDbId = decodeGlobalId(articleId)?.rawId ?? articleId;
  useTrackOpenView(
    article ? { type: OPENFRAME_RECORD_KIND.KB_ARTICLE, id: articleDbId, label: article.name || articleDbId } : null,
  );

  // An unknown id, or a folder's: there is no article to show.
  if (!article) {
    notFound();
  }

  return (
    <>
      <KnowledgeBaseFolderCrumbs folderId={article.parentId ?? null} includeFolder />
      <ArticleDetail article={article} />
    </>
  );
}
