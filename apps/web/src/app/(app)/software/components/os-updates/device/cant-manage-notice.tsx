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

const NO_REASON = ["The agent didn't report why. It checks the device again with its next report."];

/** Why the device is not manageable, each reason with what frees it, a line per reason. */
function lines(reasons: readonly string[]): string[] {
  if (reasons.length === 0) return NO_REASON;
  return reasons.map(manageabilityReason).map(({ why, advice }) => `${why}. ${advice}`);
}

/** AUTO-UPDATE of a device OpenFrame cannot update (design D1c): what manages its updates instead. */
export function CantManageNotice({ state: ref }: { state: cantManageNotice_state$key }) {
  const state = useFragment(cantManageNoticeFragment, ref);
  return (
    <OsNotice
      tone="warning"
      title="OpenFrame can't manage updates on this device"
      description={lines(state.manageability?.reasons ?? []).map(line => (
        <p key={line}>{line}</p>
      ))}
    />
  );
}
