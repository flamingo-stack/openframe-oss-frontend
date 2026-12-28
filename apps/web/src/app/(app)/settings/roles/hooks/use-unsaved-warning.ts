'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useRef } from 'react';
import { useRoleDraftStore } from './role-draft-store';

/**
 * Leaving the page with unsaved changes to `roleName` (null: none; undefined: the roles are not read yet) for another
 * one of the app: they are kept, and a toast says that they are not saved. While they are being saved, the answer says
 * it instead. A reload drops them: the store has the browser ask first.
 */
export function useUnsavedWarning(roleName: string | null | undefined, isSaving: boolean) {
  const { toast } = useToast();
  const setUnsavedRole = useRoleDraftStore(state => state.setUnsavedRole);
  useEffect(() => {
    if (roleName !== undefined) setUnsavedRole(roleName);
  }, [roleName, setUnsavedRole]);

  const savingRef = useRef(isSaving);
  useEffect(() => {
    savingRef.current = isSaving;
  }, [isSaving]);

  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(leaving.current);
    return () => {
      // Once the page is gone: a remount at once (React's development check) is no leaving, and Discard drops the edits
      // on its way out.
      leaving.current = setTimeout(() => {
        const { unsavedRole } = useRoleDraftStore.getState();
        if (unsavedRole === null || savingRef.current) return;
        toast({
          title: `Changes to ${unsavedRole} are not saved`,
          description: 'They are kept until you come back to Roles. Reloading or closing OpenFrame drops them.',
          variant: 'warning',
        });
      }, 0);
    };
  }, [toast]);
}
