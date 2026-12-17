'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type UseQueryResult, useQueries } from '@tanstack/react-query';
import { type Customer, mapOrganizationNode, type OrganizationNode } from '@/app/(app)/customers/hooks/use-customers';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { type DeviceRowFields, rowFieldsToDevice } from '@/app/(app)/devices/utils/device-transform';
import type { Dialog } from '@/app/(app)/tickets/types/dialog.types';
import { queryState } from '@/lib/query-state';
import { decodeGlobalId } from '@/lib/relay-id';
import { postGraphQl } from './graphql';
import { ensureGlobalId } from './relay-id';
import type { AssignedArticle } from './tables/knowledge-base-assigned-table';
import {
  ASSIGNMENT_TARGET_TYPES,
  type AssignmentItemType,
  type AssignmentRef,
  type AssignmentsValue,
  type ServerAssignmentTargetType,
} from './types';

const ASSIGNED_ITEMS_QUERY = `#graphql
  query AssignmentsAssignedItems($itemId: ID!, $targetType: AssignmentTargetType!, $first: Int) {
    assignedItems(itemId: $itemId, targetType: $targetType, first: $first) {
      edges {
        node {
          id
          displayName
          target {
            __typename
            id
            ... on Organization {
              organizationId
              name
              websiteUrl
              category
              numberOfEmployees
              monthlyRevenue
              contractEndDate
              createdAt
              updatedAt
              contactInformation { contacts { contactName email } }
              image { imageUrl hash }
            }
            # The row fields of deviceRowFields_machine — this list renders
            # DevicesTableBody, which draws no more than that. status and type
            # are aliased because the union's other members declare the same
            # names with different types; tagAssignments is Machine's alone.
            ... on Machine {
              machineId
              hostname
              displayName
              nickname
              machineStatus: status
              connectivity
              lastSeen
              machineType: type
              osType
              organization { id organizationId name image { imageUrl hash } }
              tagAssignments { id values taggedAt tag { id key description color } }
            }
            # What KnowledgeBaseAssignedTable draws — see toAssignedArticle.
            ... on KnowledgeBaseItem {
              articleType: type
              name
              articleStatus: status
              summary
              createdAt
            }
            ... on Ticket {
              ticketNumber
              title
              description
              statusKind
              statusDefinition { id name color kind }
              creationSource
              deviceId
              deviceHostname
              ticketOrganizationId: organizationId
              organizationName
              assignedTo
              assignedName
              createdAt
              updatedAt
              resolvedAt
            }
          }
        }
      }
    }
  }
`;

/** A safety cap on one read, not a page: the assigned lists are unbounded in practice. */
const ASSIGNED_ITEMS_LIMIT = 100;

/**
 * How many rows an assigned list draws while it loads. `ASSIGNED_ITEMS_LIMIT` is a SAFETY CAP on one read, not a page
 * or a limit the list is shown at, so the full-page rule does not apply: the list is unbounded and draws this
 * typical count (an item usually carries a handful of assignments per kind).
 */
export const ASSIGNED_ITEMS_SKELETON_ROWS = 5;

/** Every `assignedItems` read, of any item — what a write to assignments invalidates. */
export const ASSIGNED_ITEMS_QUERY_KEY = ['assignments', 'assigned-items'] as const;

interface AssignedTargetNode {
  // __typename is a GraphQL protocol field name
  __typename: 'Organization' | 'Machine' | 'Ticket' | 'KnowledgeBaseItem';
  id: string;
}

interface AssignedItemsData {
  assignedItems: {
    edges: Array<{
      node: { id: string; displayName: string; target: AssignedTargetNode | null };
    }>;
  };
}

function unaliasFields(target: AssignedTargetNode): Record<string, unknown> {
  const t = target as unknown as Record<string, unknown>;
  return {
    ...t,
    status: t.machineStatus ?? t.articleStatus ?? t.status,
    type: t.machineType ?? t.articleType ?? t.type,
    organizationId: t.ticketOrganizationId ?? t.organizationId,
  };
}

/**
 * The machine half of a target, in the shape the device transforms read.
 *
 * This query is raw POST over a union, so it has no Relay fragment reference to
 * hand `machineRowToDevice` and aliases the fields that collide across the
 * union's members. Building `DeviceRowFields` by hand is what bridges that — and
 * because that type is generated from `deviceRowFields_machine`, dropping a
 * field from this list is a compile error rather than an empty column.
 */
function toMachineRowFields(target: AssignedTargetNode): DeviceRowFields {
  const t = unaliasFields(target);
  return {
    id: target.id,
    machineId: t.machineId as string,
    hostname: t.hostname as string | null,
    displayName: t.displayName as string | null,
    nickname: t.nickname as string | null,
    osType: t.osType as DeviceRowFields['osType'],
    status: t.status as DeviceRowFields['status'],
    connectivity: (t.connectivity ?? null) as DeviceRowFields['connectivity'],
    lastSeen: t.lastSeen as DeviceRowFields['lastSeen'],
    type: t.type as DeviceRowFields['type'],
    organization: t.organization as DeviceRowFields['organization'],
    tagAssignments: t.tagAssignments as DeviceRowFields['tagAssignments'],
  };
}

/**
 * The article half of a target, in the shape the knowledge base's cells read.
 * Built field by field for the same reason as `toMachineRowFields`: the row type
 * is generated from those cells' fragments, so a field this query stops
 * selecting fails to compile instead of drawing an empty column.
 */
function toAssignedArticle(target: AssignedTargetNode): AssignedArticle {
  const t = unaliasFields(target);
  return {
    id: target.id,
    type: t.type as AssignedArticle['type'],
    name: t.name as string,
    status: t.status as AssignedArticle['status'],
    summary: t.summary as string | null,
    createdAt: t.createdAt as AssignedArticle['createdAt'],
  };
}

function toDialog(target: AssignedTargetNode): Dialog {
  const t = unaliasFields(target);
  // api-service-core hands every AssignableTarget a global id, while the ticket
  // pages key on the raw one — a global id in `/tickets/dialog?id=` is "ticket
  // not found". Guarded on the typename: a raw 24-hex ObjectId is valid base64
  // too, and an unguarded decode would mangle the few that contain a colon byte.
  const decoded = decodeGlobalId(target.id);
  const statusDefinition = t.statusDefinition as { id: string; name: string; color: string; kind: string } | null;
  return {
    id: decoded?.typename === 'Ticket' ? decoded.rawId : target.id,
    title: (t.title as string) || 'Untitled Dialog',
    owner: { type: 'CLIENT' },
    createdAt: (t.createdAt as string) || '',
    resolvedAt: (t.resolvedAt as string) ?? null,
    // The lifecycle status, mapped as the board maps it (`normalizeTicketToDialog`).
    statusId: statusDefinition?.id,
    statusName: statusDefinition?.name,
    statusColor: statusDefinition?.color,
    statusKind: statusDefinition?.kind ?? (t.statusKind as string | undefined),
    ticketNumber: t.ticketNumber as number | undefined,
    description: t.description as string | undefined,
    creationSource: t.creationSource as string | undefined,
    deviceId: t.deviceId as string | undefined,
    deviceHostname: t.deviceHostname as string | undefined,
    organizationId: t.organizationId as string | undefined,
    organizationName: t.organizationName as string | undefined,
    assignedTo: t.assignedTo as string | undefined,
    assignedName: t.assignedName as string | undefined,
  };
}

export interface AssignedItemsPayload {
  refs: AssignmentRef[];
  customers?: Customer[];
  devices?: Device[];
  articles?: AssignedArticle[];
  tickets?: Dialog[];
}

export async function fetchAssignedItems(
  itemId: string,
  targetType: ServerAssignmentTargetType,
): Promise<AssignedItemsPayload> {
  const data = await postGraphQl<AssignedItemsData>(ASSIGNED_ITEMS_QUERY, {
    itemId,
    targetType,
    first: ASSIGNED_ITEMS_LIMIT,
  });

  const refs: AssignmentRef[] = [];
  const customers: Customer[] = [];
  const devices: Device[] = [];
  const articles: AssignedArticle[] = [];
  const tickets: Dialog[] = [];

  for (const { node } of data.assignedItems.edges) {
    const target = node.target;
    if (!target) continue;
    // The server stamps `displayName` at assign time and, for a device, stamps its hostname —
    // while the Machine fields selected above carry the nickname. Name the chip like every
    // other screen does; the server label stays the fallback and the label for other targets.
    let label = node.displayName;
    switch (target.__typename) {
      case 'Organization':
        customers.push(mapOrganizationNode(unaliasFields(target) as unknown as OrganizationNode));
        break;
      case 'Machine': {
        const row = toMachineRowFields(target);
        devices.push(rowFieldsToDevice(row));
        label = getDeviceName(row) || node.displayName;
        break;
      }
      case 'KnowledgeBaseItem':
        articles.push(toAssignedArticle(target));
        break;
      case 'Ticket':
        tickets.push(toDialog(target));
        break;
    }
    refs.push({ id: target.id, label });
  }

  switch (targetType) {
    case 'ORGANIZATION':
      return { refs, customers };
    case 'DEVICE':
      return { refs, devices };
    case 'KNOWLEDGE_ARTICLE':
      return { refs, articles };
    case 'TICKET':
      return { refs, tickets };
    default: {
      // `targetType` is `never` here because the cases above cover
      // ServerAssignmentTargetType. A new member of that union fails to compile
      // rather than resolving the query with `undefined`.
      const unreachable: never = targetType;
      return unreachable;
    }
  }
}

interface UseAssignedItemsOptions {
  itemId: string | null;
  itemType: AssignmentItemType;
  enabled?: boolean;
}

export interface AssignedItemsResult {
  value: AssignmentsValue;
  customers?: Customer[];
  devices?: Device[];
  articles?: AssignedArticle[];
  tickets?: Dialog[];
  isLoading: boolean;
  /** Per kind: its read has not answered yet (a kind whose rows arrived is no longer loading). */
  loadingTypes: Partial<Record<ServerAssignmentTargetType, true>>;
  isReady: boolean;
  /** A read is paused on a lost connection: `isLoading` is false with nothing read. */
  isOffline: boolean;
  /** Per kind: its read failed or waits for the connection, so an empty list there is not "nothing assigned". */
  failedTypes: Partial<Record<ServerAssignmentTargetType, true>>;
  /** Some kind is in `failedTypes`. */
  loadFailed: boolean;
  /** Reads the kinds that failed again. */
  retry: () => void;
}

function combineAssignedItems(results: UseQueryResult<AssignedItemsPayload, Error>[]): AssignedItemsResult {
  const value: AssignmentsValue = {};
  const out: AssignedItemsResult = {
    value,
    isLoading: false,
    loadingTypes: {},
    isReady: true,
    isOffline: false,
    failedTypes: {},
    loadFailed: false,
    retry: () => {
      for (const result of results) if (result.isError) void result.refetch();
    },
  };
  ASSIGNMENT_TARGET_TYPES.forEach((type, i) => {
    const result = results[i];
    const state = queryState(result);
    if (state.isOffline) out.isOffline = true;
    if (state.isOffline || state.error !== null) {
      out.failedTypes[type] = true;
      out.loadFailed = true;
    }
    if (result.isLoading) {
      out.isLoading = true;
      out.loadingTypes[type] = true;
      out.isReady = false;
    }
    // `isLoading` alone is not enough for `isReady`, which callers treat as "the
    // answer is in" and use to prefill forms. A PAUSED query (offline) reports
    // `isLoading: false` with no data, so `isReady` went true with an EMPTY
    // assignment set — and `use-edit-article-form.ts` then reset the form to
    // `assignments: []`, making Save delete every assignment on the article.
    // `fetchStatus === 'idle'` keeps a deliberately disabled query (create mode)
    // ready, since it has nothing to wait for.
    // `isError` as well as pending: a FAILED assignments fetch also leaves `value`
    // empty with `isPending` false, and `use-edit-article-form.ts` would reset the
    // form to `assignments: []` and let Save delete them. Guarding only the paused
    // half closed only the offline half of the data loss.
    if ((result.isPending && result.fetchStatus !== 'idle') || result.isError) {
      out.isReady = false;
    }
    const payload = result.data;
    if (!payload) return;
    if (payload.refs.length) value[type] = payload.refs;
    if (payload.customers?.length) out.customers = payload.customers;
    if (payload.devices?.length) out.devices = payload.devices;
    if (payload.articles?.length) out.articles = payload.articles;
    if (payload.tickets?.length) out.tickets = payload.tickets;
  });
  return out;
}

export function useAssignedItems({ itemId, itemType, enabled = true }: UseAssignedItemsOptions): AssignedItemsResult {
  const isEnabled = enabled && !!itemId;
  // TODO(backend): drop ensureGlobalId once ai-agent's Ticket type is Relay-compliant — see relay-id.ts.
  const normalizedItemId = itemId ? ensureGlobalId(itemType, itemId) : null;

  return useQueries({
    queries: ASSIGNMENT_TARGET_TYPES.map(targetType => ({
      queryKey: [...ASSIGNED_ITEMS_QUERY_KEY, itemType, normalizedItemId, targetType],
      queryFn: () => fetchAssignedItems(normalizedItemId as string, targetType),
      enabled: isEnabled,
      staleTime: 30_000,
    })),
    combine: combineAssignedItems,
  });
}
