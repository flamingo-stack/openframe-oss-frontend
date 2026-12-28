'use client';

import { LockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, SquareAvatar, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { CustomerInfoCell } from '@/app/components/shared/customer-info-cell';
import { InfoCell } from '@/app/components/shared/info-cell';
import { formatDate, formatDateTime } from '@/lib/format-date';
import type { LiveSessionDetail, RecordingDetail } from '../../types/session-recording';
import { formatBytes, formatDurationMs } from './format';
import { keepReasonText } from './recording-keep';

/** One cell's frame: the row divider and padding of the card's grid. The cell inside is an `InfoCell`. */
function MetaFrame({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div
      className={cn(
        // Mobile rows are content-height with a 12px vertical padding
        // (Figma 775-50723); desktop rows are the fixed 80px cells.
        'flex min-w-0 items-center gap-[var(--spacing-system-xs)] border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-sf)] content-lg:h-20 content-lg:py-0',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The recording metadata card (Figma 1755-93683): Date / Resolution / Duration /
 * File size over Hostname / Customer / Employee / Expires on. The backend keeps no
 * resolution, so it is the player's: the screen size its frames are decoded at
 * (`useRecordingPlayer().resolution`), empty until one is drawn. A kept recording
 * does not expire, so its last cell reads who kept it, when and why instead
 * (1755-94111). Four columns in two rows on desktop; the tablet and mobile
 * mockups both collapse it to two columns in four rows, with the row dividers
 * always spanning the card.
 */
const CARD_CLASS =
  'grid grid-cols-2 overflow-hidden rounded-[6px] border border-ods-border bg-ods-card content-lg:grid-cols-4';

/** The employee's avatar: a step of the shared avatar scale (`AVATAR_SIZE`), drawn and held at one size. */
const EMPLOYEE_AVATAR_SIZE = 'sm';

export function RecordingMetaCard({
  recording,
  resolution,
}: {
  recording: RecordingDetail | null;
  /** "1280 × 720", from the player; absent until a desktop frame is drawn, and for a terminal recording. */
  resolution?: string;
}) {
  // Until the recording answers (or in the page's loading scope) the card draws itself in a scope: the same cells with
  // their real labels, each value, the logo and the avatar their own loading states.
  const r = useLoadingScope() ? null : recording;

  return (
    <LoadingWhen loading={!r}>
      <div className={CARD_CLASS}>
        <MetaFrame>
          <InfoCell label="Date" value={r && formatDateTime(r.startedAt)} />
        </MetaFrame>
        <MetaFrame>
          <InfoCell label="Resolution" value={resolution} />
        </MetaFrame>
        <MetaFrame>
          <InfoCell label="Duration" value={r?.durationMs != null ? formatDurationMs(r.durationMs) : null} />
        </MetaFrame>
        <MetaFrame>
          <InfoCell label="File size" value={r?.sizeBytes != null ? formatBytes(r.sizeBytes) : null} />
        </MetaFrame>
        <MetaFrame className="content-lg:border-b-0">
          <InfoCell label="Hostname" value={r?.hostname} />
        </MetaFrame>
        <MetaFrame className="content-lg:border-b-0">
          <CustomerInfoCell customer={r?.organization ?? null} />
        </MetaFrame>
        <MetaFrame className="border-b-0">
          <SquareAvatar
            variant="round"
            size={EMPLOYEE_AVATAR_SIZE}
            src={r?.employee.avatarUrl}
            alt={r?.employee.name ?? ''}
            className="shrink-0"
          />
          <InfoCell label="Employee" value={r?.employee.name} />
        </MetaFrame>
        <MetaFrame className="border-b-0">
          {r?.keep ? (
            <InfoCell
              label={`on ${formatDate(r.keep.keptAt)} for ${keepReasonText(r.keep)}`}
              icon={<LockIcon className="h-4 w-4" />}
              value={`Kept by ${r.keep.keptBy}`}
            />
          ) : (
            <InfoCell label="Expires on" value={r?.expiresAt ? formatDate(r.expiresAt) : null} />
          )}
        </MetaFrame>
      </div>
    </LoadingWhen>
  );
}

/**
 * The live session page's metadata card (Figma 1656-12080): Date / Resolution over Hostname / Customer / Employee, in
 * the recording card's grid with the cells a running session has no value for left out. On desktop the two rows keep
 * their four columns (the empty cells only carry the row divider); tablet and mobile collapse to two columns.
 */
export function LiveSessionMetaCard({
  session,
  resolution,
}: {
  session: LiveSessionDetail | null;
  resolution?: string;
}) {
  const s = useLoadingScope() ? null : session;

  return (
    <LoadingWhen loading={!s}>
      <div className={CARD_CLASS}>
        <MetaFrame>
          <InfoCell label="Date" value={s && formatDateTime(s.startedAt)} />
        </MetaFrame>
        <MetaFrame>
          <InfoCell label="Resolution" value={resolution} />
        </MetaFrame>
        <MetaFrame className="hidden content-lg:flex" />
        <MetaFrame className="hidden content-lg:flex" />
        <MetaFrame className="content-lg:border-b-0">
          <InfoCell label="Hostname" value={s?.hostname} />
        </MetaFrame>
        <MetaFrame className="content-lg:border-b-0">
          <CustomerInfoCell customer={s?.organization ?? null} />
        </MetaFrame>
        <MetaFrame className="border-b-0">
          <SquareAvatar
            variant="round"
            size={EMPLOYEE_AVATAR_SIZE}
            src={s?.employee.avatarUrl}
            alt={s?.employee.name ?? ''}
            className="shrink-0"
          />
          <InfoCell label="Employee" value={s?.employee.name} />
        </MetaFrame>
      </div>
    </LoadingWhen>
  );
}
