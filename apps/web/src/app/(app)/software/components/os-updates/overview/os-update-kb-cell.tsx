'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateKbCell_osUpdate$key } from '@/__generated__/osUpdateKbCell_osUpdate.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { kbLabel } from '../shared/os-update-presentation';

const osUpdateKbCellFragment = graphql`
  fragment osUpdateKbCell_osUpdate on OsUpdate {
    kbArticleIds
  }
`;

/** KB column: the update's first knowledge-base article. */
export function OsUpdateKbCell({ osUpdate }: { osUpdate: osUpdateKbCell_osUpdate$key }) {
  const data = useFragment(osUpdateKbCellFragment, useLoadingScope() ? null : osUpdate);
  return <ValueText value={data ? kbLabel(data.kbArticleIds) : null} skeletonWidth="w-20" />;
}
