'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import type { RoleChanges } from '../utils/role-draft';
import type { RoleRecord } from '../utils/role-record';
import { whoHasTheRole } from '../utils/role-words';

interface UnsavedChangesBarProps {
  role: RoleRecord;
  changes: RoleChanges;
  /** Why the changes cannot be saved as they are; undefined when they can. */
  problem: string | undefined;
  isSaving: boolean;
  onDiscard: () => void;
  onSave: () => void;
}

/**
 * The unsaved changes of a role, whom they reach, Discard and Save. It sticks to the bottom of the page's view, above
 * the chat's composer (see `FileTransferStatus`).
 */
export function UnsavedChangesBar({ role, changes, problem, isSaving, onDiscard, onSave }: UnsavedChangesBarProps) {
  const requires = { met: problem === undefined, reason: problem ?? '' };
  return (
    <section
      aria-label="Unsaved changes"
      className="sticky bottom-[var(--spacing-system-m)] z-30 flex flex-col gap-[var(--spacing-system-xs)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-sf)] shadow-lg"
    >
      <div className="flex flex-wrap items-center gap-[var(--spacing-system-xs)]">
        <h3 className="flex-1 whitespace-nowrap text-ods-text-primary text-h4">Unsaved changes</h3>
        <Button variant="outline" size="small" onClick={onDiscard} disabled={isSaving}>
          Discard
        </Button>
        <RequirementTooltip requires={requires} className="shrink-0">
          <Button size="small" onClick={onSave} disabled={isUnmet(requires) || isSaving} loading={isSaving}>
            Save role
          </Button>
        </RequirementTooltip>
      </div>
      <ul className="flex max-h-[3lh] flex-wrap gap-x-[var(--spacing-system-m)] overflow-y-auto text-ods-text-primary text-h6">
        {[...changes.fields, ...changes.levels].map(({ key, words }) => (
          <li key={key} className="min-w-0 break-words">
            {words}
          </li>
        ))}
      </ul>
      <p className="text-ods-text-secondary text-h6">
        {whoHasTheRole(role.holders)}.
        {changes.levels.length > 0 &&
          ' API keys that then allow more than their owner are disabled and cannot be enabled again.'}
      </p>
    </section>
  );
}
