import type { overviewSummaryCard_profile$data } from '@/__generated__/overviewSummaryCard_profile.graphql';
import { routes } from '@/lib/routes';
import { FirstPlusMore } from './first-plus-more';
import { LinkValue } from './link-value';

/**
 * The person's customers (Figma IAM, 3.17): the first, and how many more. The order is the server's: the ones the
 * directory rules give, in rule order, then the ones set by hand.
 */
export function CustomersValue({ customers }: Pick<overviewSummaryCard_profile$data, 'customers'>) {
  const [first, ...others] = customers;
  if (!first) return null;
  const href = routes.customers.details(first.organizationId);
  if (others.length === 0) return <LinkValue href={href}>{first.name}</LinkValue>;
  return <FirstPlusMore values={customers.map(({ name }) => name)} href={href} />;
}
