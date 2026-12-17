'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { Rocket01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDetail_osUpdate$key } from '@/__generated__/osUpdateDetail_osUpdate.graphql';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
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

interface OsUpdateDetailProps {
  /** Null while the update is read, and for one that does not exist. */
  update: osUpdateDetail_osUpdate$key | null;
  /** The update does not exist: the header without a skeleton, no summary. */
  missing?: boolean;
}

/** The update's title with Update All and Skip / Allow, its notices and its summary. */
export function OsUpdateDetail({ update: ref, missing = false }: OsUpdateDetailProps) {
  const update = useFragment(osUpdateDetailFragment, ref);
  const inScope = useLoadingScope();
  const handleBack = useSafeBack(routes.software.os);
  const [installOpen, setInstallOpen] = useState(false);
  const name = update ? (update.displayName ?? update.identifier) : DEFAULT_TITLE;
  const { skip, allow, busy } = useSkipOsUpdate(update?.id ?? '', name);
  const skipped = Boolean(update?.skippedAt);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <TitleBlock
        title={name}
        loading={inScope && !missing}
        backButton={{ label: 'OS & Updates', onClick: handleBack }}
        actions={
          update
            ? [
                {
                  label: 'Update All',
                  variant: 'outline',
                  disabled: skipped,
                  onClick: () => setInstallOpen(true),
                  icon: <Rocket01Icon size={24} className="text-ods-text-secondary" />,
                },
              ]
            : undefined
        }
        actionsVariant={update ? 'primary-buttons' : undefined}
        menuActions={
          update
            ? [
                {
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
        <OsUpdateNotices update={update} onAllow={allow} allowing={busy} onUpdateAll={() => setInstallOpen(true)} />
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
