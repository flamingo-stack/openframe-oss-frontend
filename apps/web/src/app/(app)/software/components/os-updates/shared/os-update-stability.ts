import { OsUpdateStabilityReasonType, OsUpdateStabilityStatus } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { pluralize } from '@/lib/pluralize';
import type { WarningValueContent } from './warning-value';

/**
 * A device's score of an update below this is "worse" (the backend's `openframe.rmm.os-update.stability.worse-than-score`,
 * 7): the score the backend counts in `OsUpdateTenantStability.worseDeviceCount`. The mark beside a device's score uses
 * the same line, so a device the update's notice counts is a device its table marks.
 */
export const WORSE_THAN_SCORE = 7;

/** "8.7", "10": a score of 1 to 10 with one decimal, a whole one without it. */
export function formatScore(score: number): string {
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
}

/** "8.7 / 10", "10 / 10": a score as the tables and the summary show it. */
export function formatStabilityScore(score: number): string {
  return `${formatScore(score)} / 10`;
}

/** What a stability cell shows: the score, or a word for a device that has none yet; the mark and its reason. */
export type StabilityValue = WarningValueContent;

interface TenantStabilityInput {
  readonly medianScore: number | null | undefined;
  readonly ratedDeviceCount: number;
  readonly collectingDeviceCount: number;
  readonly worseDeviceCount: number;
  readonly blueScreenDeviceCount: number;
  readonly problem: boolean;
}

/** The update's STABILITY (list, design U1) and Stability index (its page, U2): the median of the rated devices. */
export function tenantStabilityValue(stability: TenantStabilityInput): StabilityValue {
  if (stability.medianScore == null) {
    return stability.collectingDeviceCount > 0 ? { text: 'Collecting', muted: true } : { text: null };
  }
  return {
    text: formatStabilityScore(stability.medianScore),
    warning: stability.problem ? tenantProblemLine(stability) : undefined,
  };
}

/** Why the update is marked: the devices that got worse, the blue screens. */
export function tenantProblemLine(stability: TenantStabilityInput): string {
  const parts: string[] = [];
  if (stability.worseDeviceCount > 0) {
    parts.push(
      `${pluralize(stability.worseDeviceCount, 'device')} of ${stability.ratedDeviceCount} became unstable after it`,
    );
  }
  if (stability.blueScreenDeviceCount > 0) {
    parts.push(`${pluralize(stability.blueScreenDeviceCount, 'device')} had a blue screen`);
  }
  return parts.length > 0 ? parts.join('; ') : 'Devices became unstable after it';
}

interface DeviceStabilityInput {
  readonly status: string;
  readonly score: number | null | undefined;
  readonly reasons: readonly { readonly type: string }[];
}

const REASON_LABEL = {
  [OsUpdateStabilityReasonType.BLUE_SCREEN]: 'blue screens',
  [OsUpdateStabilityReasonType.UNEXPECTED_SHUTDOWN]: 'unexpected shutdowns',
  [OsUpdateStabilityReasonType.APP_CRASHES]: 'app crashes',
  [OsUpdateStabilityReasonType.ROLLED_BACK]: 'rolled back',
} satisfies Record<OsUpdateStabilityReasonType, string>;

/** "blue screens, app crashes": what lowered a device's score, in the backend's order. */
export function stabilityReasonsLine(reasons: readonly { readonly type: string }[]): string | null {
  if (reasons.length === 0) return null;
  const labels = reasons.map(reason => presentationFor(REASON_LABEL, reason.type) ?? reason.type.toLowerCase());
  const line = labels.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** A device's STABILITY of one update (its OS tab, design D1): the score, or where its rating is. Null = none. */
export function deviceStabilityValue(stability: DeviceStabilityInput | null | undefined): StabilityValue {
  if (!stability) return { text: null };
  if (stability.status === OsUpdateStabilityStatus.COLLECTING) return { text: 'Collecting', muted: true };
  if (stability.score == null) return { text: null };
  return {
    text: formatStabilityScore(stability.score),
    warning:
      stability.score < WORSE_THAN_SCORE
        ? (stabilityReasonsLine(stability.reasons) ?? 'Unstable after this update')
        : undefined,
  };
}

interface ReasonDetail {
  readonly type: string;
  readonly afterInstall?: number | null;
  readonly expected?: number | null;
  readonly programs: readonly string[];
}

/** ", and none before it" / ", against about 1.5 usually": the reason's count against the device's usual level. */
function usualClause(expected: number | null | undefined): string {
  if (expected == null) return '';
  return expected === 0
    ? ', none in the same time before it'
    : `, about ${formatScore(expected)} in the same time usually`;
}

/** One sentence per reason that lowered a device's score (design D1's notice): what happened since the update. */
export function stabilityReasonSentence(reason: ReasonDetail): string {
  const count = reason.afterInstall ?? 0;
  const usual = usualClause(reason.expected);
  switch (reason.type) {
    case OsUpdateStabilityReasonType.BLUE_SCREEN:
      return `${pluralize(count, 'blue screen')} since this update${usual}.`;
    case OsUpdateStabilityReasonType.UNEXPECTED_SHUTDOWN:
      return `${pluralize(count, 'unexpected shutdown')} since this update${usual}.`;
    case OsUpdateStabilityReasonType.APP_CRASHES: {
      const programs = reason.programs.length > 0 ? reason.programs.join(', ') : 'Apps';
      return `${programs} crashed ${pluralize(count, 'time')} since this update${usual}.`;
    }
    case OsUpdateStabilityReasonType.ROLLED_BACK:
      return 'The update was uninstalled after the install.';
    default:
      return `${reason.type.toLowerCase().replace(/_/g, ' ')}: ${count} since this update.`;
  }
}
