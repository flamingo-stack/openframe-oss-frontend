import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { OpenframeLockup } from '@/app/components/shared/openframe-lockup';

type SetupHeadingProps =
  | { title: ReactNode; subtitle?: ReactNode; loading?: false }
  | { loading: true; title?: undefined; subtitle?: undefined };

/**
 * Logo, title and lead of a wizard screen, centred as the design draws them.
 * Wider than the step bodies: the desktop title runs on one line at 990px and
 * the lead wraps at 730px, while forms and cards below stay at 600px. The
 * gaps are the design's: 24px between title and lead everywhere, 24px under
 * the logo on a phone and 40px from the tablet step up.
 *
 * `loading`: its skeleton, while which screen opens is not known yet; only then may the title be left out. A title is
 * static copy, so in a loading scope a heading that has one keeps it while the rest of its screen loads.
 */
export function SetupHeading({ title, subtitle, loading }: SetupHeadingProps) {
  const scoped = useLoadingScope();
  if (loading || (scoped && title === undefined)) return <SetupHeadingSkeleton />;
  return (
    <SetupHeadingBox>
      <h1 className="text-ods-text-primary text-h1">{title}</h1>
      {subtitle && <p className="max-w-[730px] text-ods-text-primary text-h4">{subtitle}</p>}
    </SetupHeadingBox>
  );
}

/**
 * The heading before the wizard knows which screen it opens on: the logo as it is, the title and the lead in the
 * heading's own boxes, at the lines the opening screens take: one and two from 640px, two and three on a phone. The
 * split is the copy's own wrap at `sm`, not the content-area steps (`TextLinesByBreakpointSkeleton`, 800px here): at
 * 720px the title is still one line.
 */
function SetupHeadingSkeleton() {
  return (
    <SetupHeadingBox>
      <TextLineSkeleton type="h1" lines={2} className="w-full max-w-[640px] sm:hidden" />
      <TextLineSkeleton type="h1" className="hidden w-full max-w-[640px] sm:flex" />
      <TextLineSkeleton type="h4" lines={3} className="w-full max-w-[480px] sm:hidden" />
      <TextLineSkeleton type="h4" lines={2} className="hidden w-full max-w-[480px] sm:flex" />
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
