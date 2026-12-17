'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ModalV2,
  ModalV2Header,
  ModalV2Title,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { INSTALL_COPY } from './install-updates/install-updates-copy';
import { InstallUpdatesFooter } from './install-updates/install-updates-footer';
import { InstallUpdatesPreview } from './install-updates/install-updates-preview';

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
    <ModalV2 isOpen={isOpen} onClose={props.onClose} size="wide">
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
    return <InstallUpdatesFooter confirmLabel={INSTALL_COPY[props.mode].confirm} onClose={props.onClose} />;
  }
  return <InstallUpdatesPreview {...props} />;
}
