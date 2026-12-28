'use client';

import { graphql, useFragment } from 'react-relay';
import type { articleDetailBody_article$key } from '@/__generated__/articleDetailBody_article.graphql';
import { lazyMarkdownRenderer } from '@/app/components/shared/lazy-markdown';

/** The text size the body renders at. */
const BODY_TEXT_SIZE = 'compact';

/** A typical article's length in body lines at every width (its own is unknown until it arrives). */
const ARTICLE_BODY_SKELETON_LINES = { phone: 10, md: 10, lg: 10 };

const ArticleMarkdown = lazyMarkdownRenderer({ lines: ARTICLE_BODY_SKELETON_LINES, textSize: BODY_TEXT_SIZE });

const articleDetailBodyFragment = graphql`
  fragment articleDetailBody_article on KnowledgeBaseItem {
    content
  }
`;

/**
 * The article itself — its markdown, rendered. Before the article answers (a loading scope) the renderer has no
 * content and draws its own loading state: a typical article's lines at the body's text size.
 */
export function ArticleDetailBody({ article }: { article: articleDetailBody_article$key | null }) {
  const data = useFragment(articleDetailBodyFragment, article);
  return (
    <ArticleMarkdown
      content={data?.content ?? ''}
      textSize={BODY_TEXT_SIZE}
      skeletonLines={ARTICLE_BODY_SKELETON_LINES}
    />
  );
}
