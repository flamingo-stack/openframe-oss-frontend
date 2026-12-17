'use client';

import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';

interface DeleteOsPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  policyName: string;
  onConfirm: () => void;
  deleting: boolean;
}

/** Delete Policy's confirmation: what happens to the policy's devices. */
export function DeleteOsPolicyModal({ isOpen, onClose, policyName, onConfirm, deleting }: DeleteOsPolicyModalProps) {
  return (
    <ModalV2 isOpen={isOpen} onClose={onClose}>
      <ModalV2Header>
        <ModalV2Title>Delete Policy</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <p className="text-ods-text-secondary text-h6">
          {`Delete ${policyName}? Its devices stop getting updates on their own and wait in the "no auto-update" banner.`}
        </p>
      </ModalV2Content>
      <ModalV2Footer>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={onConfirm} disabled={deleting} loading={deleting}>
          Delete Policy
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
