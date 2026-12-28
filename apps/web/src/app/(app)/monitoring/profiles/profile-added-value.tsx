'use client';

import Link from 'next/link';
import { useUsersById } from '@/app/hooks/use-users-by-id';
import { formatDate } from '@/lib/format-date';
import { rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import type { Profile } from './profile-record';

/** "11/23/26 by Kai Novak", the name linking to the employee; the date alone when the author is not a known user. */
export function ProfileAddedValue({ profile }: { profile: Profile }) {
  const { users } = useUsersById([profile.createdBy]);
  const author = profile.createdBy ? users.get(rawIdOfType('User', profile.createdBy)) : undefined;
  const date = formatDate(profile.createdAt);
  if (!author) return date;
  return (
    <Link
      href={routes.settings.employeeDetails(author.rawId)}
      className="whitespace-normal text-ods-text-primary underline hover:text-ods-accent"
    >
      {date} by {author.name}
    </Link>
  );
}
