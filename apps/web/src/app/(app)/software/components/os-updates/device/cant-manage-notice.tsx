'use client';

import { graphql, useFragment } from 'react-relay';
import type { cantManageNotice_state$key } from '@/__generated__/cantManageNotice_state.graphql';
import { OsNotice } from '../shared/os-notice';
import { manageabilityReason } from '../shared/os-update-presentation';

const cantManageNoticeFragment = graphql`
  fragment cantManageNotice_state on DeviceOsState {
    manageability {
      reasons
    }
  }
`;

/** Why the device is not manageable, as the agent names it, and what frees it. */
function description(reasons: readonly string[]): string {
  const why = reasons.length > 0 ? `${reasons.map(manageabilityReason).join('; ')}. ` : '';
  return `${why}Remove that setting, and OpenFrame starts updating the device by itself.`;
}

/** AUTO-UPDATE of a device OpenFrame cannot update (design D1c): what manages its updates instead. */
export function CantManageNotice({ state: ref }: { state: cantManageNotice_state$key }) {
  const state = useFragment(cantManageNoticeFragment, ref);
  return (
    <OsNotice
      tone="warning"
      title="OpenFrame can't manage updates on this device"
      description={description(state.manageability?.reasons ?? [])}
    />
  );
}
