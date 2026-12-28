'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { Rocket01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDetail_osUpdate$key } from '@/__generated__/osUpdateDetail_osUpdate.graphql';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { SOFTWARE_SECTIONS } from '../../shared/software-sections';
import { InstallUpdatesModal } from '../shared/install-updates-modal';
import { OsUpdateNotices } from './os-update-notices';
import { OsUpdateSummary } from './os-update-summary';
import { useSkipOsUpdate } from './use-skip-os-update';

const osUpdateDetailFragment = graphql`
  fragment osUpdateDetail_osUpdate on OsUpdate {
    id
    identifier
    displayName
    skippedAt
    ...osUpdateNotices_osUpdate
    ...osUpdateSummary_osUpdate
  }
`;

const DEFAULT_TITLE = 'OS Update';

/**
 * The lines an update's name takes while it loads, by the width of the page. Windows names an update in a sentence
 * ("2026-12 Security Update (KB5143579) (26300.10251)", 49 to 63 characters on the stand, a cumulative update ~95),
 * so the title wraps (`titleWrap`) instead of cutting off the KB, and its loading lines follow the content's width,
 * not the window's. Measured on QA (11 updates): four lines in the split view's column beside Update All (the default
 * at 1000 and 1440), two on a phone's window (7 of 11; 2 take one line, 2 take three), two at `content-md`.
 * `phoneWindow` tells the phone apart from the narrow column: one count for both dropped a phone's page 32-64px.
 */
const TITLE_SKELETON_LINES = { phoneWindow: 2, phone: 4, md: 2, lg: 1 } as const;

interface OsUpdateDetailProps {
  /** Null while the update is read, and for one that does not exist. */
  update: osUpdateDetail_osUpdate$key | null;
  /** The update does not exist: the header without a skeleton, no summary. */
  missing?: boolean;
  /** The pending devices that only wait for a restart, for the exploited notice. */
  restartPendingCount?: number;
}

/** The update's title with Update All and Skip / Allow, its notices and its summary. */
export function OsUpdateDetail({ update: ref, missing = false, restartPendingCount = 0 }: OsUpdateDetailProps) {
  const update = useFragment(osUpdateDetailFragment, ref);
  const inScope = useLoadingScope();
  const handleBack = useSafeBack(routes.software.os);
  const [installOpen, setInstallOpen] = useState(false);
  const name = update ? (update.displayName ?? update.identifier) : DEFAULT_TITLE;
  const { skip, allow, busy } = useSkipOsUpdate(update?.id ?? '', name);
  const skipped = Boolean(update?.skippedAt);
  // RBAC: all three need Manage on Software. Skip and Allow hold for every customer, Update All for the devices one sees.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');
  const skipRequires = useEveryCustomerRequirement('SOFTWARE_MANAGE');

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <TitleBlock
        title={name}
        loading={inScope && !missing}
        titleWrap
        titleSkeletonLines={TITLE_SKELETON_LINES}
        backButton={{ label: SOFTWARE_SECTIONS.os.label, onClick: handleBack }}
        actions={
          update
            ? [
                {
                  label: 'Update All',
                  variant: 'outline',
                  disabled: skipped,
                  onClick: () => setInstallOpen(true),
                  icon: <Rocket01Icon size={24} className="text-ods-text-secondary" />,
                  requires,
                },
              ]
            : undefined
        }
        // `menu-primary`, not `primary-buttons`: that variant draws no "…" menu, and Skip / Allow live in it (design U2).
        actionsVariant={update ? 'menu-primary' : undefined}
        menuActions={
          update
            ? [
                {
                  requires: skipRequires,
                  items: [
                    skipped
                      ? { id: 'allow', label: 'Allow This Update', onClick: allow, disabled: busy }
                      : { id: 'skip', label: 'Skip This Update', onClick: skip, disabled: busy },
                  ],
                },
              ]
            : undefined
        }
      />
      {update && (
        <OsUpdateNotices
          update={update}
          restartPendingCount={restartPendingCount}
          onAllow={allow}
          onSkip={skip}
          busy={busy}
          onUpdateAll={() => setInstallOpen(true)}
          requires={requires}
          skipRequires={skipRequires}
        />
      )}
      {!missing && <OsUpdateSummary update={update ?? null} />}
      {update && (
        <InstallUpdatesModal
          mode="install"
          isOpen={installOpen}
          onClose={() => setInstallOpen(false)}
          scope={{ osUpdateId: update.id }}
        />
      )}
    </div>
  );
}
