'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateInstalledCell_osUpdate$key } from '@/__generated__/osUpdateInstalledCell_osUpdate.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { installedSummary } from '../shared/os-update-presentation';

const osUpdateInstalledCellFragment = graphql`
  fragment osUpdateInstalledCell_osUpdate on OsUpdate {
    installedDeviceCount
    pendingDeviceCount
    failedDeviceCount
  }
`;

/** INSTALLED column: "19 of 28, 1 failed". */
export function OsUpdateInstalledCell({ osUpdate }: { osUpdate: osUpdateInstalledCell_osUpdate$key }) {
  const data = useFragment(osUpdateInstalledCellFragment, useLoadingScope() ? null : osUpdate);
  const summary = data
    ? installedSummary(data.installedDeviceCount, data.pendingDeviceCount, data.failedDeviceCount)
    : null;
  return <ValueText value={summary} skeletonWidth="w-16" />;
}
