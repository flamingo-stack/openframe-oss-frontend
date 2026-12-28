'use client';

import { useEffect, useRef } from 'react';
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

/**
 * Every role of the tenant: which kind it is and who holds it. Beside the editor the list has a height and a scroll of
 * its own: a role far down it opens an editor that is still in view.
 */
export function RoleList({ roles, selectedId, changedId, onSelect }: RoleListProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // The open role is in sight, also one opened by a link or just made. Only the list moves: `scrollIntoView` would move
  // the page and the shell around it too (see `scrollToFirstInvalidField`).
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector('[aria-current]');
    if (!list || !card) return;
    const view = list.getBoundingClientRect();
    const { top, bottom } = card.getBoundingClientRect();
    if (top < view.top) list.scrollTop -= view.top - top;
    else if (bottom > view.bottom) list.scrollTop += bottom - view.bottom;
  }, [selectedId]);

  return (
    <nav aria-label="Roles" className="flex flex-col gap-[var(--spacing-system-m)]">
      <ul
        ref={listRef}
        className="flex flex-col gap-[var(--spacing-system-xs)] content-md:max-h-[min(45rem,60dvh)] content-md:overflow-y-auto"
      >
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
