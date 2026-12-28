'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import type { AccessLevel } from '@/generated/schema-enums';
import type { RoleEdits } from '../hooks/use-role-draft';
import type { RolesData } from '../hooks/use-roles';
import { brokenDependencies, setLevel } from '../utils/level-rules';
import { dependencyInWords, movedInWords } from '../utils/level-words';
import { deleteProblem, duplicateProblem, type Editor, editProblem, isOwnerRole } from '../utils/role-access';
import { withEdits } from '../utils/role-draft';
import { descriptionProblem, nameProblem } from '../utils/role-fields';
import type { RoleRecord } from '../utils/role-record';
import { RoleHeader } from './role-header';
import { RoleLevels } from './role-levels';
import { RoleNotes } from './role-notes';
import { UnsavedChangesBar } from './unsaved-changes-bar';

interface RoleEditorProps {
  role: RoleRecord;
  data: RolesData;
  editor: Editor;
  edits: RoleEdits;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** One role: what it is, its level on every area, and the changes not saved yet. */
export function RoleEditor({ role, data, editor, edits, onDuplicate, onDelete }: RoleEditorProps) {
  const { toast } = useToast();
  const { isSaving, takenName } = edits;
  const draft = edits.draft?.roleId === role.id ? edits.draft : null;
  const edited = withEdits(role, draft);
  const isChanged = edits.changedRole?.id === role.id;

  const readOnlyReason = editProblem(role, editor);
  const otherNames = data.roles.filter(({ id }) => id !== role.id).map(({ name }) => name);
  if (takenName !== null && takenName !== role.name) otherNames.push(takenName);
  const problems = role.builtIn
    ? {}
    : { name: nameProblem(edited.name, otherNames), description: descriptionProblem(edited.description) };
  const broken = brokenDependencies(edited.levels, data.rules.dependencies).map(dependencyInWords);
  const saveProblem = readOnlyReason ?? problems.name ?? problems.description ?? broken[0];

  const changeLevel = (area: string, level: AccessLevel) => {
    const { levels, moved } = setLevel(edited.levels, area, level, data.rules);
    edits.setLevels(role, levels);
    const words = movedInWords(moved);
    if (words) toast({ ...words, variant: 'info' });
  };

  return (
    <div className="flex min-w-0 flex-col gap-[var(--spacing-system-l)]">
      <RoleHeader
        role={role}
        edited={edited}
        readOnlyReason={readOnlyReason}
        problems={problems}
        disabled={isSaving}
        onField={(field, value) => edits.setField(role, field, value)}
        duplicate={
          isOwnerRole(role) ? null : { problem: duplicateProblem(role, data.roles, editor), onClick: onDuplicate }
        }
        remove={role.builtIn ? null : { problem: deleteProblem(role, editor), onClick: onDelete }}
      />
      {isChanged && edits.isStale && (
        <AttentionAlert
          variant="warning"
          title="Someone else changed this role"
          description="Your changes are on top of what they saved. Check them, then save."
        />
      )}
      <RoleLevels
        sections={data.sections}
        rules={data.rules}
        role={role}
        levels={edited.levels}
        template={data.roles.find(({ id }) => id === role.template) ?? null}
        ownLevels={editor.ownLevels}
        disabled={readOnlyReason !== undefined || isSaving}
        onChange={changeLevel}
      />
      <RoleNotes />
      {draft && isChanged && (
        <UnsavedChangesBar
          role={role}
          changes={edits.changes}
          problem={saveProblem}
          isSaving={isSaving}
          onDiscard={edits.discard}
          onSave={() => edits.save(role, draft)}
        />
      )}
    </div>
  );
}
