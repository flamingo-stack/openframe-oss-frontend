'use client';

import { notFound, useSearchParams } from 'next/navigation';
import { ArticleDetailView } from '../components/article-detail/article-detail-view';
import { KnowledgeBasePageShell } from '../components/shared/knowledge-base-page-shell';

export default function ArticleDetailsPage() {
  const id = useSearchParams().get('id');
  if (!id) {
    notFound();
  }
  return (
    // Keyed by id: the router reuses this segment when only `?id=` changes. The shell holds the boundary, so going back
    // to an article is a new visit, read under a new retry key (`useRetryKey`).
    <KnowledgeBasePageShell key={id} errorMessage="Couldn't load this article.">
      <ArticleDetailView articleId={id} />
    </KnowledgeBasePageShell>
  );
}
