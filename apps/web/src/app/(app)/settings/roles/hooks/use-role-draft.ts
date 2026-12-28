'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect } from 'react';
import type { Levels } from '../utils/level-rules';
import {
  changesOf,
  hasChanges,
  levelEdits,
  newDraft,
  NO_CHANGES,
  type RoleChanges,
  type RoleDraft,
} from '../utils/role-draft';
import type { RoleRecord } from '../utils/role-record';
import { useRoleDraftStore } from './role-draft-store';
import { useSaveRole } from './use-save-role';
import { useUnsavedWarning } from './use-unsaved-warning';

export interface RoleEdits {
  /** What was typed and picked, even when it changes nothing; the editor draws it over its role. */
  draft: RoleDraft | null;
  /** The role with unsaved changes; null without any. */
  changedRole: RoleRecord | null;
  changes: RoleChanges;
  /** Someone else saved that role since the edits began. */
  isStale: boolean;
  setLevels: (role: RoleRecord, levels: Levels) => void;
  setField: (role: RoleRecord, field: 'name' | 'description', value: string) => void;
  discard: () => void;
  save: (role: RoleRecord, draft: RoleDraft) => void;
  isSaving: boolean;
  /** A name the backend refused as taken, before the roles read again say whose it is. */
  takenName: string | null;
}

/**
 * The edits of a role over the roles as last read (null: not read yet), and saving them. They outlive the page
 * (`useUnsavedWarning`).
 */
export function useRoleDraft(roles: readonly RoleRecord[] | null, refetch: () => Promise<void>): RoleEdits {
  const { toast } = useToast();
  const draft = useRoleDraftStore(state => state.draft);
  const setDraft = useRoleDraftStore(state => state.setDraft);
  const { save, isSaving, takenName } = useSaveRole({
    // Only while they are still the saved ones.
    onSaved: saved => useRoleDraftStore.getState().draft === saved && setDraft(null),
    refetch,
  });
  const role = roles?.find(({ id }) => id === draft?.roleId);
  const changes = draft && role ? changesOf(role, draft) : NO_CHANGES;
  const changedRole = role && hasChanges(changes) ? role : null;
  useUnsavedWarning(roles ? (changedRole?.name ?? null) : undefined, isSaving);

  const goneRole = roles && draft && !role ? draft.roleName : null;
  useEffect(() => {
    if (goneRole === null) return;
    setDraft(null);
    toast({
      title: `${goneRole} was deleted`,
      description: 'Someone else deleted the role you were editing. Your changes went with it.',
      variant: 'warning',
    });
  }, [goneRole, setDraft, toast]);

  const edit = (edited: RoleRecord, change: Partial<RoleDraft>) => {
    const own = draft?.roleId === edited.id ? draft : newDraft(edited);
    // Nothing is changed yet: the edits begin now, on the role as it is now.
    setDraft({ ...own, ...(changedRole ? {} : { version: edited.version }), ...change });
  };

  return {
    draft,
    changedRole,
    changes,
    isStale: changedRole !== null && draft?.version !== changedRole.version,
    setLevels: (edited, levels) => edit(edited, { levels: levelEdits(edited, levels) }),
    setField: (edited, field, value) => edit(edited, { [field]: value }),
    discard: () => setDraft(null),
    save,
    isSaving,
    takenName,
  };
}
