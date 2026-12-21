'use client';

import { OpenframeLockup } from '@/app/components/shared/openframe-lockup';
import { InstallerLinkView } from './components/installer-link-view';

/**
 * Public installer download page (New Device → Send to Client), opened by the client the MSP sent the link to.
 *
 * Outside `(app)`: no session, no app chrome, no sign-in screen. The token is a query parameter (`?token=`), not a
 * path segment, so the static export builds the page too (`src/lib/ROUTES.md`). `of-standalone-shell` supplies the
 * safe-area insets the app layout would otherwise apply (globals.css).
 */
export default function InstallPage() {
  return (
    <div className="of-standalone-shell flex min-h-screen flex-col items-center gap-[var(--spacing-system-xlf)] bg-ods-bg p-[var(--spacing-system-xlf)]">
      <OpenframeLockup />
      <main className="flex w-full max-w-[640px] flex-col gap-[var(--spacing-system-lf)]">
        <InstallerLinkView />
      </main>
    </div>
  );
}
