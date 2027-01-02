'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { type PageActionButton, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface DetailTitleProps {
  title: string;
  /** The title is the record's answer and it is still loading — drawn as a bar (so it is in a loading scope). */
  loading?: boolean;
  /** The header's buttons, read off the record: none while it loads. */
  actions?: PageActionButton[];
}

/**
 * A Software detail page's title and breadcrumbs, for the pages whose title is
 * the record itself. The levels above it are links while the record loads and for
 * an id with no record, since the way out has to survive both.
 */
export function DetailTitle({ title, loading, actions }: DetailTitleProps) {
  const inScope = useLoadingScope();
  return (
    <TitleBlock
      title={title}
      loading={loading || inScope}
      breadcrumbs={[]}
      actions={actions}
      actionsVariant={actions ? 'primary-buttons' : undefined}
    />
  );
}
