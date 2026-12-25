import { graphql, useFragment } from 'react-relay';
import type { employeeAccessRow_user$key } from '@/__generated__/employeeAccessRow_user.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { formatDate } from '@/lib/format-date';
import type { PersonAccess } from '../employees/person-access';
import { HiddenAccess } from '../employees/person-access-cell';

const employeeAccessRowFragment = graphql`
  fragment employeeAccessRow_user on User {
    createdAt
  }
`;

interface EmployeeAccessRowProps {
  /** null while the record is read (a loading scope). */
  user: employeeAccessRow_user$key | null;
  /** null: hidden from the signed-in person, or not read yet. */
  access: PersonAccess | null;
}

/** Under the card's main row, with roles drawn: every customer the person has, by name, and when they joined. */
export function EmployeeAccessRow({ user, access }: EmployeeAccessRowProps) {
  const data = useFragment(employeeAccessRowFragment, user);
  const names = access && (access.customerNames.join(', ') || access.customers);
  return (
    <div className="flex items-start gap-[var(--spacing-system-m)] border-t border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
      <InfoCell
        // Every name is drawn, on as many lines as they take: this is where the list's "3 customers" is spelled out.
        value={
          names ? <span className="whitespace-normal [overflow-wrap:anywhere]">{names}</span> : data && <HiddenAccess />
        }
        label="Customers"
      />
      <InfoCell value={data?.createdAt ? formatDate(data.createdAt) : null} label="Joined" />
    </div>
  );
}
