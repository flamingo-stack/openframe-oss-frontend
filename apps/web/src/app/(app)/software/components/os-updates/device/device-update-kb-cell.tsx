'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdateKbCell_update$key } from '@/__generated__/deviceUpdateKbCell_update.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { kbLabel } from '../shared/os-update-presentation';

const deviceUpdateKbCellFragment = graphql`
  fragment deviceUpdateKbCell_update on DeviceOsUpdate {
    osUpdate {
      kbArticleIds
    }
  }
`;

/** KB column of the device's updates: the update's article, if it names one. */
export function DeviceUpdateKbCell({ update: ref }: { update: deviceUpdateKbCell_update$key }) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const update = useFragment(deviceUpdateKbCellFragment, useLoadingScope() ? null : ref);
  return <ValueText value={update ? kbLabel(update.osUpdate?.kbArticleIds ?? []) : null} skeletonWidth="w-20" />;
}
