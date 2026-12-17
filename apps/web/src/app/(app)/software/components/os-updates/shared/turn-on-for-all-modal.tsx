'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ModalConfirmFooter } from './modal-confirm-footer';
import { ModalTable } from './modal-table';
import { TurnOnForAllPreview } from './turn-on-for-all/turn-on-for-all-preview';
import {
  TURN_ON_FOR_ALL_LABEL,
  TURN_ON_TARGET_COLUMNS,
  turnOnTargetRowId,
} from './turn-on-for-all/turn-on-target-columns';

interface TurnOnForAllModalProps {
  isOpen: boolean;
  onClose: () => void;
  organizationIds: readonly string[];
  /** The page reads its counts again. */
  onTurnedOn: () => void;
}

/** Turn On for All, with a preview of where the devices go; read each time the modal opens. */
export function TurnOnForAllModal({ isOpen, ...props }: TurnOnForAllModalProps) {
  return (
    <ModalV2 isOpen={isOpen} onClose={props.onClose} size="wide">
      <ModalV2Header>
        <ModalV2Title>Turn On Auto-Update for All</ModalV2Title>
      </ModalV2Header>
      {isOpen && <TurnOnForAllContent {...props} />}
    </ModalV2>
  );
}

/** The preview's read, the whole output of its own component: in its scope the body draws its loading form. */
function TurnOnForAllContent(props: Omit<TurnOnForAllModalProps, 'isOpen'>) {
  return (
    <LoadingSuspense label="Loading the auto-update preview">
      <TurnOnForAllBody {...props} />
    </LoadingSuspense>
  );
}

function TurnOnForAllBody(props: Omit<TurnOnForAllModalProps, 'isOpen'>) {
  if (useLoadingScope()) {
    return (
      <>
        <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
          <ModalTable rows={null} columns={TURN_ON_TARGET_COLUMNS} getRowId={turnOnTargetRowId} />
        </ModalV2Content>
        <ModalConfirmFooter confirmLabel={TURN_ON_FOR_ALL_LABEL} onClose={props.onClose} />
      </>
    );
  }
  return <TurnOnForAllPreview {...props} />;
}
