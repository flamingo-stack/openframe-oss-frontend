import { queryOptions } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/app/(app)/tickets/constants';
import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { apiClient } from '@/lib/api-client';
import { pluralize } from '@/lib/pluralize';
import { getQueryClient } from '@/lib/query-client';

/**
 * Who can approve a request the person's own role refused (CU-17tkuw6j7w5): the backend's list, and the sentence every
 * surface says it with.
 *
 * Read only after that refusal, never for a request on screen: the backend asks every person of the tenant about each
 * action in it. `/chat/graphql`, the saas-ai-agent's schema: raw POST by the app's rule for that service.
 */
export const APPROVAL_APPROVERS_QUERY = `
  query GetApprovalApprovers($approvalRequestId: ID!) {
    approvalRequestApprovers(approvalRequestId: $approvalRequestId) {
      firstName
      lastName
    }
  }
`;

export interface ApprovalApprover {
  firstName?: string | null;
  lastName?: string | null;
}

/** The frontend spec's words for an Approve the person's own role does not cover, when nobody can be named. */
export const APPROVAL_NEEDED_TEXT = 'Approval needed from someone whose role allows all actions in this request';

const MAX_NAMES = 3;

/** How long a refusal waits for the names before it stays said without them. */
const NAMES_DEADLINE_MS = 3_000;

export const approvalApproversQueryKeys = {
  all: ['approval-approvers'] as const,
  byRequest: (approvalRequestId: string) => [...approvalApproversQueryKeys.all, approvalRequestId] as const,
};

/**
 * One entry per request, so the toast and the Remember or Forget card that say the same refusal share one read and one
 * deadline. `networkMode`: offline the read fails at once, instead of waiting for the connection and naming people late.
 */
export function approvalApproversQuery(approvalRequestId: string) {
  return queryOptions({
    queryKey: approvalApproversQueryKeys.byRequest(approvalRequestId),
    queryFn: async (): Promise<ApprovalApprover[]> => {
      const read = apiClient.post<GraphQlResponse<{ approvalRequestApprovers: ApprovalApprover[] | null }>>(
        API_ENDPOINTS.GRAPHQL,
        { query: APPROVAL_APPROVERS_QUERY, variables: { approvalRequestId } },
      );
      const late = new Promise<never>((_, reject) => {
        setTimeout(reject, NAMES_DEADLINE_MS, new Error('Who can approve was not answered in time'));
      });
      return extractGraphQlData(await Promise.race([read, late])).approvalRequestApprovers ?? [];
    },
    retry: false,
    networkMode: 'always',
  });
}

const anyOf = new Intl.ListFormat('en', { type: 'disjunction' });

/** "Approval needed from Ann Lee, Bo Chen, Cy Diaz, or 4 others": any one of them is enough. */
export function approvalNeededFrom(approvers: readonly ApprovalApprover[]): string {
  const names = approvers
    .map(({ firstName, lastName }) => [firstName?.trim(), lastName?.trim()].filter(Boolean).join(' '))
    .filter(Boolean)
    .slice(0, MAX_NAMES);
  if (names.length === 0) return APPROVAL_NEEDED_TEXT;
  const others = approvers.length - names.length;
  if (others > 0) names.push(pluralize(others, 'other'));
  return `Approval needed from ${anyOf.format(names)}`;
}

/**
 * The sentence for the refusal of an Approve (`resolveApprovalRequest` puts the request's id on its error), with the
 * names once they are read. Never fails, and never waits past the read's deadline.
 */
export async function approvalNeededText(refusal: unknown): Promise<string> {
  const { approvalRequestId } = Object(refusal) as { approvalRequestId?: unknown };
  if (typeof approvalRequestId !== 'string') return APPROVAL_NEEDED_TEXT;
  return getQueryClient()
    .fetchQuery(approvalApproversQuery(approvalRequestId))
    .then(approvalNeededFrom)
    .catch(() => APPROVAL_NEEDED_TEXT);
}
