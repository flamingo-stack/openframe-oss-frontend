'use client';

import { notFound, useSearchParams } from 'next/navigation';
import { KnowledgeBaseView } from '../components/item-list/knowledge-base-view';
import { KnowledgeBasePageShell } from '../components/shared/knowledge-base-page-shell';

export default function FolderPage() {
  const id = useSearchParams().get('id');
  if (!id) {
    notFound();
  }
  return (
    // Keyed by id: the router reuses this segment when only `?id=` changes. The shell holds the boundary, so going back
    // to a folder is a new visit, its list read under a new retry key (`useRetryKey`).
    <KnowledgeBasePageShell key={id} errorMessage="Couldn't load this folder.">
      <KnowledgeBaseView folderId={id} />
    </KnowledgeBasePageShell>
  );
}
