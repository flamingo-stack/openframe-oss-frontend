'use client';

import {
  Card,
  SquareAvatar,
  Tag,
  TruncateText,
  LoadingWhen,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, readInlineData, useFragment } from 'react-relay';
import type { articleDetailSummary_article$key } from '@/__generated__/articleDetailSummary_article.graphql';
import type { articleDetailSummary_person$key } from '@/__generated__/articleDetailSummary_person.graphql';
import { DeletedUserAvatar, isDeletedUserStatus } from '@/app/components/shared/deleted-user';
import { InfoCell } from '@/app/components/shared/info-cell';
import { formatDate } from '@/lib/format-date';
import { getFullImageUrl } from '@/lib/image-url';
import { ARTICLE_STATUS_VARIANT, toArticleStatus } from '../shared/article-status';

const articleDetailSummaryFragment = graphql`
  fragment articleDetailSummary_article on KnowledgeBaseItem {
    status
    createdAt
    updatedAt
    createdBy
    createdByUser {
      ...articleDetailSummary_person
    }
    lastModifiedBy
    lastModifiedByUser {
      ...articleDetailSummary_person
    }
  }
`;

/** Someone the card names. The save of the edit form answers the same fields, so the card is right straight after it. */
const articleDetailSummaryPersonFragment = graphql`
  fragment articleDetailSummary_person on User @inline {
    firstName
    lastName
    email
    status
    image {
      imageUrl
      hash
    }
  }
`;

interface ArticlePerson {
  name: string;
  imageUrl: string | undefined;
  /** A deleted account keeps its name here, drawn as deleted. */
  deleted: boolean;
}

function toArticlePerson(ref: articleDetailSummary_person$key): ArticlePerson {
  const user = readInlineData(articleDetailSummaryPersonFragment, ref);
  return {
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email,
    imageUrl: getFullImageUrl(user.image?.imageUrl, user.image?.hash),
    deleted: isDeletedUserStatus(user.status),
  };
}

// The labels that are the same for every article, so the loading card draws them for real.
const LABELS = { author: 'Author', status: 'Status' } as const;

const CELL_CLASSES = 'h-20';

/** The card's frame — three cells in a row on a wide screen, two over one below `lg`. */
function SummaryCard({ author, updated, status }: { author: ReactNode; updated: ReactNode; status: ReactNode }) {
  return (
    <Card className="border-ods-border px-[var(--spacing-system-mf)] py-0">
      <div className="grid grid-cols-2 gap-x-[var(--spacing-system-mf)] content-lg:grid-cols-3">
        {author}
        {updated}
        <div
          className="col-span-2 -mx-[var(--spacing-system-mf)] border-t border-ods-border content-lg:hidden"
          aria-hidden
        />
        {status}
      </div>
    </Card>
  );
}

/** The author's cell: the avatar beside the name, then the same `InfoCell` as its neighbours (its own loading bar). */
function AuthorCell({ avatar, name }: { avatar: ReactNode; name: ReactNode }) {
  return (
    <div className={`flex min-w-0 items-center gap-[var(--spacing-system-xsf)] ${CELL_CLASSES}`}>
      {avatar}
      <InfoCell label={LABELS.author} value={name} />
    </div>
  );
}

/**
 * The line under the date: who edited the article last, or only "Updated" when that is nobody but its writer, or
 * somebody without an account (an AI agent). Inline elements: it is a cell's label.
 */
function UpdatedLabel({ editor }: { editor: ArticlePerson | null }) {
  if (!editor) return 'Updated';
  if (!editor.deleted) {
    return (
      <TruncateText as="span" variant="h6" tone="secondary">
        {`Edited by ${editor.name}`}
      </TruncateText>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <span className="shrink-0">Edited by</span>
      <DeletedUserAvatar size="sm" className="h-[1lh] w-[1lh]" />
      <TruncateText as="span" variant="h6" className="text-ods-error">
        {editor.name}
      </TruncateText>
    </span>
  );
}

/**
 * Who wrote the article, who edited it last and when, and whether it is live. Before the article answers (a loading
 * scope, or no article yet) the card renders itself in a scope: a bar for every value and for the line under the date,
 * which names the editor, the other labels for real, and the avatar's own shape.
 */
export function ArticleDetailSummary({ article }: { article: articleDetailSummary_article$key | null }) {
  const data = useFragment(articleDetailSummaryFragment, article);
  const author = data?.createdByUser ? toArticlePerson(data.createdByUser) : null;
  // The ids tell the two apart, never the names: every self-deleted account has the same one.
  const isEditedByAnother = data?.lastModifiedBy !== data?.createdBy;
  const editor = isEditedByAnother && data?.lastModifiedByUser ? toArticlePerson(data.lastModifiedByUser) : null;
  const articleStatus = toArticleStatus(data?.status);

  return (
    <LoadingWhen loading={!data}>
      <SummaryCard
        author={
          <AuthorCell
            avatar={
              author?.deleted ? (
                <DeletedUserAvatar size="md" />
              ) : (
                <SquareAvatar
                  src={author?.imageUrl}
                  fallback={author?.name ?? 'A'}
                  alt={author?.name ?? 'Author'}
                  size="md"
                  variant="round"
                />
              )
            }
            name={
              // Nothing while the article loads: the cell draws its own bar for the name.
              data && (
                <TruncateText className={author?.deleted ? 'text-ods-error' : undefined}>
                  {author?.name ?? 'Unknown'}
                </TruncateText>
              )
            }
          />
        }
        updated={
          <InfoCell
            className={CELL_CLASSES}
            label={<UpdatedLabel editor={editor} />}
            labelSkeletonWidth="w-32"
            value={data ? formatDate(data.updatedAt ?? data.createdAt) : null}
            skeletonWidth="w-24"
          />
        }
        status={
          <InfoCell
            className={CELL_CLASSES}
            label={LABELS.status}
            // No label while the article loads: the tag draws its own skeleton in the cell's scope.
            value={<Tag variant={ARTICLE_STATUS_VARIANT[articleStatus]} label={data ? articleStatus : null} />}
          />
        }
      />
    </LoadingWhen>
  );
}
