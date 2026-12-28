'use client';

import {
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { pluralize } from '@/lib/pluralize';
import { ModalConfirmFooter } from '../shared/modal-confirm-footer';
import { policiesLeft, type PolicyDevice } from './policy-device';

interface MoveDevicesModalProps {
  /** The devices Save takes from other policies; null = nothing to ask. */
  devices: readonly PolicyDevice[] | null;
  policyName: string;
  onClose: () => void;
  onConfirm: () => void;
}

/** Asked before Save when it takes devices from other policies: how many, and which policies they leave. */
export function MoveDevicesModal({ devices, policyName, onClose, onConfirm }: MoveDevicesModalProps) {
  const count = devices?.length ?? 0;
  return (
    <ModalV2 isOpen={devices !== null} onClose={onClose}>
      <ModalV2Header>
        <ModalV2Title>Move Devices</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <p className="text-ods-text-secondary text-h6">
          {`${pluralize(count, 'device')} will move to ${policyName} from: ${policiesLeft(devices ?? [])}. A device is in one policy at a time.`}
        </p>
      </ModalV2Content>
      <ModalConfirmFooter confirmLabel="Move and Save" onClose={onClose} onConfirm={onConfirm} />
    </ModalV2>
  );
}
