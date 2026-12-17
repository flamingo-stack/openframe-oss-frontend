import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import type { ReactNode } from 'react';
import { OpenframeLockup } from '@/app/components/shared/openframe-lockup';

/**
 * Logo, title and lead of a wizard screen, centred as the design draws them.
 * Wider than the step bodies: the desktop title runs on one line at 990px and
 * the lead wraps at 730px, while forms and cards below stay at 600px. The
 * gaps are the design's: 24px between title and lead everywhere, 24px under
 * the logo on a phone and 40px from the tablet step up.
 */
export function SetupHeading({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <SetupHeadingBox>
      <h1 className="text-ods-text-primary text-h1">{title}</h1>
      {subtitle && <p className="max-w-[730px] text-ods-text-primary text-h4">{subtitle}</p>}
    </SetupHeadingBox>
  );
}

/**
 * The heading before the wizard knows which screen it opens on: the logo as it is, a title bar and a two-line lead
 * (every opening screen's lead is two lines on a desktop), in the heading's own boxes.
 */
export function SetupHeadingSkeleton() {
  return (
    <SetupHeadingBox>
      <TextLineSkeleton type="h1" className="w-full max-w-[640px]" />
      <TextLineSkeleton type="h4" lines={2} className="w-full max-w-[480px]" />
    </SetupHeadingBox>
  );
}

function SetupHeadingBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full max-w-[990px] flex-col items-center gap-[var(--spacing-system-lf)] text-center sm:gap-[var(--spacing-system-xl)]">
      <OpenframeLockup />
      <div className="flex w-full flex-col items-center gap-[var(--spacing-system-lf)]">{children}</div>
    </div>
  );
}
