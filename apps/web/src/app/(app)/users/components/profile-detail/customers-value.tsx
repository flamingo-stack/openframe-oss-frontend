import Link from 'next/link';
import type { overviewSummaryCard_profile$data } from '@/__generated__/overviewSummaryCard_profile.graphql';
import { routes } from '@/lib/routes';
import { LinkValue } from './link-value';

/** The person's customers: the ones the directory rules give, in rule order, then the ones set by hand. */
export function CustomersValue({ customers }: Pick<overviewSummaryCard_profile$data, 'customers'>) {
  const [only, ...others] = customers;
  if (only && others.length === 0) {
    return <LinkValue href={routes.customers.details(only.organizationId)}>{only.name}</LinkValue>;
  }
  return (
    <span className="whitespace-normal break-words">
      {customers.map(({ organizationId, name }, index) => (
        <span key={organizationId}>
          {index > 0 && ', '}
          <Link href={routes.customers.details(organizationId)} className="text-ods-accent hover:underline">
            {name}
          </Link>
        </span>
      ))}
    </span>
  );
}
