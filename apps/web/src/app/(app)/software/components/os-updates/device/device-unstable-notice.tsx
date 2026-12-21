'use client';

import { graphql, useFragment } from 'react-relay';
import type {
  deviceUnstableNotice_updates$data,
  deviceUnstableNotice_updates$key,
} from '@/__generated__/deviceUnstableNotice_updates.graphql';
import { OsUpdateStabilityStatus } from '@/generated/schema-enums';
import { parseInstant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { OsNotice } from '../shared/os-notice';
import { kbLabel } from '../shared/os-update-presentation';
import { formatScore, stabilityReasonSentence, WORSE_THAN_SCORE } from '../shared/os-update-stability';

const deviceUnstableNoticeFragment = graphql`
  fragment deviceUnstableNotice_updates on DeviceOsUpdate @relay(plural: true) {
    identifier
    title
    osUpdate {
      id
      displayName
      kbArticleIds
    }
    stability {
      installedAt
      installedTogether
      status
      score
      reasons {
        type
        afterInstall
        expected
        programs
      }
    }
  }
`;

type UpdateRow = deviceUnstableNotice_updates$data[number];
type RatedRow = UpdateRow & { readonly stability: NonNullable<UpdateRow['stability']> };

const RATED = new Set<string>([OsUpdateStabilityStatus.PRELIMINARY, OsUpdateStabilityStatus.FINAL]);

function installedTime(row: RatedRow): number {
  return parseInstant(row.stability.installedAt)?.getTime() ?? 0;
}

/**
 * The update the device became unstable after: its latest install go, when one of that go's updates scored under the
 * line. An older go that scored low is history the device has moved on from (a later install rated it again).
 */
export function unstableUpdate(rows: readonly UpdateRow[]): RatedRow | null {
  const installed = rows.filter((row): row is RatedRow => row.stability != null);
  if (installed.length === 0) return null;
  const latest = Math.max(...installed.map(installedTime));
  const unstable = installed.filter(
    row =>
      installedTime(row) === latest &&
      RATED.has(row.stability.status) &&
      row.stability.score != null &&
      row.stability.score < WORSE_THAN_SCORE,
  );
  return unstable.sort((a, b) => (a.stability.score ?? 0) - (b.stability.score ?? 0))[0] ?? null;
}

function nameOf(row: UpdateRow): string {
  return kbLabel(row.osUpdate?.kbArticleIds ?? []) ?? row.title ?? row.osUpdate?.displayName ?? row.identifier;
}

/**
 * The device's notice above its Windows Update card (design D1): "Unstable after KB…", why, and Open Update. Nothing
 * while the updates are read: most devices have no notice, so the wait holds no room for one.
 */
export function DeviceUnstableNotice({ updates: ref }: { updates: deviceUnstableNotice_updates$key | null }) {
  const rows = useFragment(deviceUnstableNoticeFragment, ref);
  const update = rows ? unstableUpdate(rows) : null;
  if (!rows || !update) return null;
  const { stability } = update;
  const byIdentifier = new Map(rows.map(row => [row.identifier, row]));
  const together = stability.installedTogether.map(id => {
    const row = byIdentifier.get(id);
    return row ? nameOf(row) : id;
  });
  const lines = [
    ...stability.reasons.map(stabilityReasonSentence),
    together.length > 0
      ? `It was installed together with ${together.join(', ')}, so ${together.length === 1 ? 'either one' : 'any of them'} could be the cause.`
      : null,
    stability.score != null
      ? `Stability on this device since this update: ${formatScore(stability.score)} of 10.`
      : null,
  ].filter((line): line is string => line !== null);
  return (
    <OsNotice
      tone="warning"
      title={`Unstable after ${nameOf(update)}`}
      description={lines.map(line => (
        <p key={line}>{line}</p>
      ))}
      actions={update.osUpdate ? [{ label: 'Open Update', href: routes.software.osUpdate(update.osUpdate.id) }] : []}
    />
  );
}
