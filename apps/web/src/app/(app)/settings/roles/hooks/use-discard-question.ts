'use client';

import { useState } from 'react';
import type { RoleEdits } from './use-role-draft';

interface DiscardQuestion {
  isOpen: boolean;
  roleName: string;
  changes: string[];
  proceed: () => void;
  /** Told that the user stays on the page (a breadcrumb waits for the answer). */
  stay?: () => void;
}

/**
 * One role is edited at a time: what would leave it (`leave`) asks first whether to drop its unsaved changes, and goes
 * on at once when there are none, or when they are on their way to the backend and can no longer be dropped. The question
 * keeps its words while it closes.
 */
export function useDiscardQuestion({ changedRole, changes, isSaving, discard }: RoleEdits) {
  const [question, setQuestion] = useState<DiscardQuestion | null>(null);
  const close = () => setQuestion(asked => asked && { ...asked, isOpen: false });
  const asks = !!changedRole && !isSaving;
  const ask = (proceed: () => void, stay?: () => void) => {
    const words = [...changes.fields, ...changes.levels].map(change => change.words);
    setQuestion({ isOpen: true, roleName: changedRole?.name ?? '', changes: words, proceed, stay });
  };
  return {
    question,
    leave: (proceed: () => void) => {
      if (asks) ask(proceed);
      else proceed();
    },
    /** The same question for a breadcrumb: whether the page may be left. */
    mayLeave: (): boolean | Promise<boolean> =>
      asks
        ? new Promise<boolean>(resolve =>
            ask(
              () => resolve(true),
              () => resolve(false),
            ),
          )
        : true,
    cancel: () => {
      close();
      question?.stay?.();
    },
    confirm: () => {
      close();
      discard();
      question?.proceed();
    },
  };
}
