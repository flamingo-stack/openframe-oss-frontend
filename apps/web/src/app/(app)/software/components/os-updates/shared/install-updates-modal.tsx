'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { INSTALL_COPY } from './install-updates/install-updates-copy';
import { InstallUpdatesPreview } from './install-updates/install-updates-preview';
import { InstallUpdatesTable } from './install-updates/install-updates-table';
import { ModalConfirmFooter } from './modal-confirm-footer';
import { LIST_MODAL_WIDTH } from './modal-table';

/** Update All (`install`), or Retry All (`retry`): only the installs that failed. */
export type InstallMode = 'install' | 'retry';

/** What the command covers: customers on the fleet-wide page, one update, or one device. */
export interface InstallScope {
  organizationIds?: readonly string[];
  osUpdateId?: string;
  machineId?: string;
}

interface InstallUpdatesModalProps {
  mode: InstallMode;
  isOpen: boolean;
  onClose: () => void;
  scope: InstallScope;
  /** "Customers: All customers" above the list, on the fleet-wide page. */
  customersLabel?: string;
  /** The page reads its rows again once the command is sent. */
  onSent?: () => void;
}

/** What an install button would send, and the send itself; the preview is read each time the modal opens. */
export function InstallUpdatesModal({ isOpen, ...props }: InstallUpdatesModalProps) {
  return (
    <ModalV2 isOpen={isOpen} onClose={props.onClose} className={LIST_MODAL_WIDTH}>
      <ModalV2Header>
        <ModalV2Title>{INSTALL_COPY[props.mode].title}</ModalV2Title>
      </ModalV2Header>
      {isOpen && <InstallUpdatesContent {...props} />}
    </ModalV2>
  );
}

/** The modal's read, the whole output of its own component: in its scope the body draws its loading form. */
function InstallUpdatesContent(props: Omit<InstallUpdatesModalProps, 'isOpen'>) {
  return (
    <LoadingSuspense label="Loading the updates to send">
      <InstallUpdatesBody {...props} />
    </LoadingSuspense>
  );
}

function InstallUpdatesBody(props: Omit<InstallUpdatesModalProps, 'isOpen'>) {
  if (useLoadingScope()) {
    const copy = INSTALL_COPY[props.mode];
    return (
      <>
        <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
          <p className="text-ods-text-secondary text-h6">{copy.intro}</p>
          <TextLineSkeleton type="h6" className="w-24" />
          <InstallUpdatesTable preview={null} mode={props.mode} />
        </ModalV2Content>
        <ModalConfirmFooter confirmLabel={copy.confirm} onClose={props.onClose} />
      </>
    );
  }
  return <InstallUpdatesPreview {...props} />;
}
