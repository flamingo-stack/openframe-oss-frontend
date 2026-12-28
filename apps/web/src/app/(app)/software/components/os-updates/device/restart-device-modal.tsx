'use client';

import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';

interface RestartDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceName: string;
  onConfirm: () => void;
  restarting: boolean;
}

/** Restart Now's confirmation: the device restarts without asking its user. */
export function RestartDeviceModal({ isOpen, onClose, deviceName, onConfirm, restarting }: RestartDeviceModalProps) {
  return (
    <ModalV2 isOpen={isOpen} onClose={onClose}>
      <ModalV2Header>
        <ModalV2Title>Restart Now</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <p className="text-ods-text-secondary text-h6">
          {`${deviceName} restarts Windows right away, without asking its user. Unsaved work on it is lost.`}
        </p>
      </ModalV2Content>
      <ModalV2Footer>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="accent" onClick={onConfirm} disabled={restarting} loading={restarting}>
          Restart Now
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
