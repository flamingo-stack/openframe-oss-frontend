'use client';

import type { RoleRecord } from '../utils/role-record';
import { RoleCard } from './role-card';

interface RoleListProps {
  roles: readonly RoleRecord[];
  /** The role in the editor; marked where the editor is beside the list. */
  selectedId: string;
  /** The role with unsaved changes. */
  changedId: string | null;
  onSelect: (id: string) => void;
}

/** Every role of the tenant: which kind it is and who holds it. */
export function RoleList({ roles, selectedId, changedId, onSelect }: RoleListProps) {
  return (
    <nav aria-label="Roles" className="flex flex-col gap-[var(--spacing-system-m)]">
      <ul className="flex flex-col gap-[var(--spacing-system-xs)]">
        {roles.map(role => (
          <li key={role.id}>
            <RoleCard
              role={role}
              isSelected={role.id === selectedId}
              isChanged={role.id === changedId}
              onSelect={() => onSelect(role.id)}
            />
          </li>
        ))}
      </ul>
      <p className="text-ods-text-secondary text-h6">
        A custom role is deleted only when nobody holds it: no person, no invite, no key. To retire one in use, change
        its holders’ role first. Owner and Admin cannot be edited.
      </p>
    </nav>
  );
}
