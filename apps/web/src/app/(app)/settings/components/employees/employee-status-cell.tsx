'use client';

import { DataTable, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { employeeStatusCell_user$key } from '@/__generated__/employeeStatusCell_user.graphql';
import { formatDate } from '@/lib/format-date';
import { EmployeeStatusTag } from './employee-status-tag';

const employeeStatusCellFragment = graphql`
  fragment employeeStatusCell_user on User {
    status
    createdAt
  }
`;

interface EmployeeStatusCellProps {
  user: employeeStatusCell_user$key;
  /** Says when the person joined, beside the status. */
  joined?: boolean;
}

/** "Joined 3/14/26", the date as the app writes one; nothing for a person whose date the backend does not know. */
export function joinedText(createdAt: string | null | undefined): string | undefined {
  return createdAt ? `Joined ${formatDate(createdAt)}` : undefined;
}

/** STATUS column of the users table. */
export function EmployeeStatusCell({ user, joined }: EmployeeStatusCellProps) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const data = useFragment(employeeStatusCellFragment, useLoadingScope() ? null : user);
  // A row, not the cell's column: the chip keeps its own width instead of stretching across the cell.
  const joinedOn = joined && joinedText(data?.createdAt);
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <EmployeeStatusTag status={data?.status ?? null} />
      {joinedOn && (
        <TruncateText variant="h6" tone="secondary">
          {joinedOn}
        </TruncateText>
      )}
    </div>
  );
}

/** STATUS column in the grid layout: the chip on the row's one line. */
export function EmployeeStatusGridCell({ user, joined }: EmployeeStatusCellProps) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const data = useFragment(employeeStatusCellFragment, useLoadingScope() ? null : user);
  return (
    <DataTable.Cell
      tag={<EmployeeStatusTag status={data?.status ?? null} />}
      secondary={joined ? joinedText(data?.createdAt) : undefined}
    />
  );
}
