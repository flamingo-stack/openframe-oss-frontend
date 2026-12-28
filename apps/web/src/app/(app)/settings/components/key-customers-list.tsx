import { pluralize } from '@/lib/pluralize';
import type { KeyAccessView } from '../utils/api-key-access';

/** Every customer the key names, one a line; the count alone where no name may be read. */
export function KeyCustomersList({ access }: { access: KeyAccessView }) {
  const { customers, customerNames, unnamedCustomers } = access;
  if (customerNames.length === 0) return customers;
  return (
    <ul className="flex flex-col">
      {customerNames.map((name, index) => (
        // Two customers may share a name; the list is never reordered while it is shown.
        <li key={`${index}-${name}`} className="[overflow-wrap:anywhere]">
          {name}
        </li>
      ))}
      {unnamedCustomers > 0 && <li>{pluralize(unnamedCustomers, 'more customer')}</li>}
    </ul>
  );
}
