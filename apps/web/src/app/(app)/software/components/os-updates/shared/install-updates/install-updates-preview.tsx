'use client';

import { ModalV2Content } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { installUpdatesPreviewQuery as PreviewQueryType } from '@/__generated__/installUpdatesPreviewQuery.graphql';
import { pluralize } from '@/lib/pluralize';
import type { InstallMode, InstallScope } from '../install-updates-modal';
import { ModalConfirmFooter } from '../modal-confirm-footer';
import { INSTALL_COPY, installStartSentence } from './install-updates-copy';
import { InstallUpdatesTable } from './install-updates-table';
import { useSendOsUpdates } from './use-send-os-updates';

/**
 * What an install button would send (designs U1c, U1c2, U1g): the updates, how many devices start now and how many
 * when they are back online. One query with both previews' shapes, the mode picking the field.
 */
const installUpdatesPreviewQuery = graphql`
  query installUpdatesPreviewQuery($input: OsUpdateInstallInput!, $retry: Boolean!) {
    install: osUpdateInstallPreview(input: $input) @skip(if: $retry) {
      deviceCount
      onlineDeviceCount
      offlineDeviceCount
      updates {
        identifier
      }
      ...installUpdatesTable_preview
    }
    retry: osUpdateRetryFailedPreview(input: $input) @include(if: $retry) {
      deviceCount
      onlineDeviceCount
      offlineDeviceCount
      updates {
        identifier
      }
      ...installUpdatesTable_preview
    }
  }
`;

function toInput(scope: InstallScope) {
  return {
    machineId: scope.machineId ?? null,
    osUpdateId: scope.osUpdateId ?? null,
    organizationIds: scope.organizationIds && scope.organizationIds.length > 0 ? [...scope.organizationIds] : null,
  };
}

interface InstallUpdatesPreviewProps {
  mode: InstallMode;
  scope: InstallScope;
  customersLabel?: string;
  onClose: () => void;
  onSent?: () => void;
}

export function InstallUpdatesPreview({ mode, scope, customersLabel, onClose, onSent }: InstallUpdatesPreviewProps) {
  const input = toInput(scope);
  const data = useLazyLoadQuery<PreviewQueryType>(
    installUpdatesPreviewQuery,
    { input, retry: mode === 'retry' },
    { fetchPolicy: 'network-only' },
  );
  const preview = (mode === 'retry' ? data.retry : data.install) ?? null;
  const { send, sending } = useSendOsUpdates(mode, () => {
    onSent?.();
    onClose();
  });
  const copy = INSTALL_COPY[mode];
  const empty = !preview || preview.updates.length === 0 || preview.deviceCount === 0;

  return (
    <>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
        {customersLabel && (
          <p className="text-ods-text-secondary text-h6">
            Customers: <span className="text-ods-text-primary">{customersLabel}</span>
          </p>
        )}
        {empty ? (
          <p className="text-ods-text-secondary text-h6">{copy.nothing}</p>
        ) : (
          <>
            <p className="text-ods-text-secondary text-h6">{copy.intro}</p>
            <p className="text-ods-text-secondary text-h6">{pluralize(preview.updates.length, 'update')}</p>
            <InstallUpdatesTable preview={preview} mode={mode} />
            <p className="text-ods-text-secondary text-h6">{installStartSentence(preview, mode)}</p>
          </>
        )}
      </ModalV2Content>
      <ModalConfirmFooter
        confirmLabel={copy.confirm}
        onClose={onClose}
        onConfirm={() => send(input)}
        disabled={empty}
        busy={sending}
      />
    </>
  );
}
