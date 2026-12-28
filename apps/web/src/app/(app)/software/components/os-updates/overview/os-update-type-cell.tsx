'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateTypeCell_osUpdate$key } from '@/__generated__/osUpdateTypeCell_osUpdate.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { classificationLabel } from '../shared/os-update-presentation';

const osUpdateTypeCellFragment = graphql`
  fragment osUpdateTypeCell_osUpdate on OsUpdate {
    classification
  }
`;

/** TYPE column: the update's classification. */
export function OsUpdateTypeCell({ osUpdate }: { osUpdate: osUpdateTypeCell_osUpdate$key }) {
  const data = useFragment(osUpdateTypeCellFragment, useLoadingScope() ? null : osUpdate);
  return <ValueText value={data ? classificationLabel(data.classification) : null} skeletonWidth="w-20" />;
}
