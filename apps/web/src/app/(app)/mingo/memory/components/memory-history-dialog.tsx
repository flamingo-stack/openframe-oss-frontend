'use client';

import {
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { MemoryHistory } from './memory-history';

export function MemoryHistoryDialog({
  entryId,
  isOpen,
  onClose,
}: {
  entryId: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>Fact history</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <MemoryHistory entryId={entryId} enabled={isOpen} heading={false} />
      </ModalV2Content>
    </ModalV2>
  );
}
