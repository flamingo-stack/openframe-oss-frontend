'use client';

import { DataTable, Tag, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { knowledgeBaseItemNameCell_item$data } from '@/__generated__/knowledgeBaseItemNameCell_item.graphql';
import { KnowledgeBaseArticleStatus, KnowledgeBaseItemType } from '@/generated/schema-enums';
import { ARTICLE_STATUS_VARIANT } from './article-status';
import { KB_ITEM_ICON } from './knowledge-base-item-icon';

/** The NAME column's values — typed off the cell's fragment, so a list that is not on Relay is checked against it. */
export type KnowledgeBaseItemNameProps = Omit<knowledgeBaseItemNameCell_item$data, ' $fragmentType'> & {
  /** The folder the row is in — for a list whose rows come from different folders. */
  folder?: string;
  /**
   * The cell's form in a grid table: one line (the glyph, the name, the status, then the folder and the summary beside
   * them). Default: the card row's two lines.
   */
  grid?: boolean;
};

/**
 * NAME column: the glyph, the name, the status of an article that is not live,
 * and under them the folder (where the list says it) and an article's summary. While the item is read (a loading
 * scope, no name yet) the tile is static chrome (an article's glyph), and the name
 * and the caption are bars.
 */
export function KnowledgeBaseItemName({ type, name, status, summary, folder, grid }: KnowledgeBaseItemNameProps) {
  const loading = useLoadingScope() && !name;
  const isFolder = type === KnowledgeBaseItemType.FOLDER;
  const caption = [folder, isFolder ? null : summary].filter(Boolean).join(' · ');
  const Icon = KB_ITEM_ICON[isFolder ? KnowledgeBaseItemType.FOLDER : KnowledgeBaseItemType.ARTICLE];
  const flag =
    status === KnowledgeBaseArticleStatus.DRAFT || status === KnowledgeBaseArticleStatus.ARCHIVED ? status : null;

  if (grid) {
    return (
      <DataTable.Cell
        leading={{ type: 'icon', icon: <Icon size={16} className="shrink-0" /> }}
        text={name}
        tag={flag ? <Tag variant={ARTICLE_STATUS_VARIANT[flag]} label={flag} /> : undefined}
        secondary={caption || undefined}
      />
    );
  }

  return (
    <div className="flex h-20 w-full items-center gap-[var(--spacing-system-m)]">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-ods-border">
        <Icon size={16} className="shrink-0 text-ods-text-secondary" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-[var(--spacing-system-xsf)]">
          {/* The tooltip trigger is the flex item, so it is what has to be allowed to shrink. The loading bar is a share of it, so it takes the row. */}
          <div className={cn('min-w-0', loading && 'flex-1')}>
            <TruncateText>{name}</TruncateText>
          </div>
          {flag && <Tag variant={ARTICLE_STATUS_VARIANT[flag]} label={flag} className="shrink-0" />}
        </div>
        {(loading || caption) && (
          <TruncateText variant="h6" tone="secondary">
            {caption}
          </TruncateText>
        )}
      </div>
    </div>
  );
}
