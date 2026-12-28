'use client';

import { useState } from 'react';
import type { RoleEdits } from './use-role-draft';

interface DiscardQuestion {
  isOpen: boolean;
  roleName: string;
  changes: string[];
  proceed: () => void;
}

/**
 * One role is edited at a time: what would leave it (`leave`) asks first whether to drop its unsaved changes, and goes
 * on at once when there are none, or when they are on their way to the backend and can no longer be dropped. The question
 * keeps its words while it closes.
 */
export function useDiscardQuestion({ changedRole, changes, isSaving, discard }: RoleEdits) {
  const [question, setQuestion] = useState<DiscardQuestion | null>(null);
  const close = () => setQuestion(asked => asked && { ...asked, isOpen: false });
  return {
    question,
    leave: (proceed: () => void) => {
      if (!changedRole || isSaving) {
        proceed();
        return;
      }
      const words = [...changes.fields, ...changes.levels].map(change => change.words);
      setQuestion({ isOpen: true, roleName: changedRole.name, changes: words, proceed });
    },
    cancel: close,
    confirm: () => {
      close();
      discard();
      question?.proceed();
    },
  };
}
