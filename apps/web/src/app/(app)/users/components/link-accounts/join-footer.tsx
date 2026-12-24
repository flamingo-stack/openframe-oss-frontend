'use client';

import { Button, ModalV2Footer } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { JOIN_PROFILES_TITLE } from './join-texts';

/** The modal's two buttons, the same while the pair is read, when it cannot be joined, and in the form. */
export function JoinFooter({
  onCancel,
  onJoin,
  isJoining = false,
}: {
  onCancel: () => void;
  /** Left out: the pair is still read, or cannot be joined. */
  onJoin?: () => void;
  isJoining?: boolean;
}) {
  return (
    <ModalV2Footer>
      <Button variant="outline" onClick={onCancel} disabled={isJoining} className="flex-1">
        Cancel
      </Button>
      <Button variant="accent" onClick={onJoin} disabled={!onJoin} loading={isJoining} className="flex-1">
        {JOIN_PROFILES_TITLE}
      </Button>
    </ModalV2Footer>
  );
}
