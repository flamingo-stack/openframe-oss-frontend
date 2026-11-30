/**
 * A customer as the raw (non-Relay) organization reads give it: the assignments' customers list maps its
 * `... on Organization` targets here (`mapOrganizationNode`). The customers page reads its list through Relay
 * (`customers-table.tsx`, its own row fragment).
 */
export interface Customer {
  id: string;
  organizationId: string;
  name: string;
  websiteUrl: string;
  contact: {
    name: string;
    email: string;
  };
  industry: string;
  mrrUsd: number;
  numberOfEmployees: number;
  contractDue: string;
  lastActivity: string;
  imageUrl?: string | null;
  imageHash?: string | null;
}

export interface OrganizationNode {
  id: string;
  organizationId: string;
  name?: string | null;
  websiteUrl?: string | null;
  category?: string | null;
  numberOfEmployees?: number | null;
  monthlyRevenue?: number | null;
  contractEndDate?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  lastActivityAt?: string | null;
  contactInformation?: {
    contacts?: Array<{ contactName?: string | null; email?: string | null }> | null;
  } | null;
  image?: { imageUrl?: string | null; hash?: string | null } | null;
}

export function mapOrganizationNode(node: OrganizationNode): Customer {
  const primaryContact = node.contactInformation?.contacts?.[0];
  return {
    id: node.id,
    organizationId: node.organizationId,
    name: node.name ?? '',
    websiteUrl: node.websiteUrl ?? '',
    contact: {
      name: primaryContact?.contactName ?? '',
      email: primaryContact?.email ?? '',
    },
    industry: node.category ?? '',
    mrrUsd: node.monthlyRevenue ?? 0,
    numberOfEmployees: node.numberOfEmployees ?? 0,
    contractDue: node.contractEndDate ?? '',
    lastActivity: node.lastActivityAt || node.updatedAt || node.createdAt || new Date().toISOString(),
    imageUrl: node.image?.imageUrl ?? null,
    imageHash: node.image?.hash ?? null,
  };
}

/**
 * The react-query prefix of every raw `organizations` read still on react-query: the devices filter's customer
 * options (`['organizations', 'options', …]`) and the Devices page's "add a customer first" probe
 * (`['organizations', 'has-any']`). A customer change invalidates it beside `markListChanged('customers')`, which the
 * paged customers list (Relay) reads.
 */
export const customersQueryKeys = {
  all: ['organizations'] as const,
};
