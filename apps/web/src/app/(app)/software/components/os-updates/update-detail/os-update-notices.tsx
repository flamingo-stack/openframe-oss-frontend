'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type {
  osUpdateNotices_osUpdate$data,
  osUpdateNotices_osUpdate$key,
} from '@/__generated__/osUpdateNotices_osUpdate.graphql';
import { parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { OsNotice } from '../shared/os-notice';
import { WORSE_THAN_SCORE } from '../shared/os-update-stability';
import { exploitedNotice } from './exploited-notice';

const osUpdateNoticesFragment = graphql`
  fragment osUpdateNotices_osUpdate on OsUpdate {
    skippedAt
    skippedByUser {
      firstName
      lastName
    }
    exploited
    pendingDeviceCount
    stability {
      ratedDeviceCount
      worseDeviceCount
      blueScreenDeviceCount
      problem
      installedTogether {
        identifier
        title
      }
    }
  }
`;

/** The updates installed in the same go the notice names: the backend lists the most frequent first, up to 5. */
const TOGETHER_NAMED = 2;

interface OsUpdateNoticesProps {
  update: osUpdateNotices_osUpdate$key;
  /** Of the devices without the update in effect, those that only wait for a restart. */
  restartPendingCount: number;
  onAllow: () => void;
  onSkip: () => void;
  /** Skip or Allow is on its way. */
  busy: boolean;
  onUpdateAll: () => void;
  /** What Update All needs: Manage on Software (RBAC). */
  requires: ActionRequirement;
  /** What Skip and Allow need: every customer too, as a skipped update is skipped for all of them. */
  skipRequires: ActionRequirement;
}

/**
 * The notices under the title (designs U2, U2c): the update is skipped; or its devices became unstable after it, and a
 * vulnerability it fixes is being exploited, each its own notice.
 */
export function OsUpdateNotices({
  update: ref,
  restartPendingCount,
  onAllow,
  onSkip,
  busy,
  onUpdateAll,
  requires,
  skipRequires,
}: OsUpdateNoticesProps) {
  const update = useFragment(osUpdateNoticesFragment, ref);
  const notInstalled = update.pendingDeviceCount;
  if (update.skippedAt) {
    return (
      <OsNotice
        tone="info"
        title={skippedTitle(update)}
        description={`OpenFrame won't install it on the ${pluralize(notInstalled, 'device')} that ${dont(notInstalled)} have it, and won't remove it where it's installed. A device without a policy may still get it from Windows itself.`}
        actions={[{ label: 'Allow This Update', onClick: onAllow, disabled: busy, requires: skipRequires }]}
      />
    );
  }
  const exploited = update.exploited ? exploitedNotice(notInstalled, restartPendingCount) : null;
  if (!update.stability.problem && !exploited) return null;
  return (
    <>
      {update.stability.problem && (
        <OsNotice
          tone="warning"
          title={unstableTitle(update.stability)}
          description={<UnstableDescription update={update} />}
          actions={
            notInstalled > 0
              ? [{ label: 'Skip This Update', onClick: onSkip, disabled: busy, requires: skipRequires }]
              : []
          }
        />
      )}
      {exploited && (
        <OsNotice
          tone="warning"
          title="A vulnerability this update fixes is being exploited"
          description={exploited.description}
          actions={exploited.canInstall ? [{ label: 'Update All', primary: true, onClick: onUpdateAll, requires }] : []}
        />
      )}
    </>
  );
}

/** "Skipped by Kai Novak just now"; without the name when the user is gone or gave none. */
function skippedTitle({ skippedAt, skippedByUser }: osUpdateNotices_osUpdate$data): string {
  const name = [skippedByUser?.firstName, skippedByUser?.lastName].filter(Boolean).join(' ');
  const when = skippedAt ? parseInstant(skippedAt) : null;
  return ['Skipped', name && `by ${name}`, when && formatRelativeTime(when).toLowerCase()].filter(Boolean).join(' ');
}

function dont(count: number): string {
  return count === 1 ? "doesn't" : "don't";
}

type Stability = osUpdateNotices_osUpdate$data['stability'];

/** "2 devices became unstable after this update", or the blue screens when no score went under the line. */
function unstableTitle(stability: Stability): string {
  if (stability.worseDeviceCount > 0) {
    return `${pluralize(stability.worseDeviceCount, 'device')} became unstable after this update`;
  }
  return `${pluralize(stability.blueScreenDeviceCount, 'device')} had a blue screen after this update`;
}

/** What the backend knows of the problem, the updates that came with it, and what Skip would spare (design U2). */
function UnstableDescription({ update }: { update: osUpdateNotices_osUpdate$data }) {
  const { stability, pendingDeviceCount: notInstalled } = update;
  const together = stability.installedTogether.slice(0, TOGETHER_NAMED).map(item => item.title ?? item.identifier);
  const lines = [
    stability.worseDeviceCount > 0 && stability.blueScreenDeviceCount > 0
      ? `${pluralize(stability.blueScreenDeviceCount, 'device')} had a blue screen after it.`
      : null,
    stability.worseDeviceCount > 0
      ? `${stability.worseDeviceCount} of ${pluralize(stability.ratedDeviceCount, 'rated device')} scored under ${WORSE_THAN_SCORE} of 10 in the days after the install.`
      : null,
    together.length > 0
      ? `It was installed together with ${together.join(' and ')}, so either one could be the cause.`
      : null,
    notInstalled > 0
      ? `Skip it to keep it off the ${pluralize(notInstalled, 'device')} that ${dont(notInstalled)} have it yet.`
      : null,
  ].filter((line): line is string => line !== null);
  return (
    <>
      {lines.map(line => (
        <p key={line}>{line}</p>
      ))}
    </>
  );
}
