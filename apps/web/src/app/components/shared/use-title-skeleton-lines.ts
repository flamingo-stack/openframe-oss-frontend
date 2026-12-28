'use client';

import { useContentMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';

/**
 * The lines a page's loading title takes (`PageLayout` / `TitleBlock` `titleSkeletonLines`) where the title can wrap: on
 * a phone. From `content-md` up the title is one truncated line in a column as wide as its text, so a bar that fills its
 * column would have no width at all: there the title block draws its one bar of a width of its own.
 */
export function useTitleSkeletonLines<Lines>(lines: Lines): Lines | undefined {
  return useContentMdUp() ? undefined : lines;
}
