import { pluralize } from '@/lib/pluralize';

export const EVERY_CUSTOMER = 'Every customer';

/** The customers of someone's access, in words. */
export interface CustomersInWords {
  /** "Every customer", the one customer's name, or how many there are. */
  customers: string;
  /** The customers by name, where there is a name to show. Empty for every customer. */
  customerNames: string[];
  /** How many more customers there are, whose names the person may not read. */
  unnamedCustomers: number;
}

export const ALL_CUSTOMERS: CustomersInWords = { customers: EVERY_CUSTOMER, customerNames: [], unnamedCustomers: 0 };

/** `count` customers, of which these are the names that may be read. */
export function customersInWords(count: number, names: readonly string[]): CustomersInWords {
  const customerNames = [...names].sort((a, b) => a.localeCompare(b));
  const [only] = customerNames;
  return {
    customers: count === 1 && only ? only : count === 0 ? 'No customers' : pluralize(count, 'customer'),
    customerNames,
    unnamedCustomers: count - customerNames.length,
  };
}

/** Every name, for the line under "3 customers"; nothing where the line above names them already. */
export function namesUnder({ customerNames }: CustomersInWords): string | undefined {
  return customerNames.length > 1 ? customerNames.join(', ') : undefined;
}
