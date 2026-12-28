import { type MemoryOrganization, memoryGraphql, memoryQueryKeys } from './memory-api';
import { MemoryWriteError } from './memory-write-error';

export interface ApprovalRule {
  id: string;
  toolName: string;
  /** The tool as people name it, independent of a call's arguments. */
  toolTitle: string;
  organization: MemoryOrganization;
  scope: 'SESSION' | 'ALWAYS';
  enabled: boolean;
}

const APPROVAL_RULE_FIELDS = 'id toolName toolTitle organization { id name } scope enabled';
const APPROVAL_RULES_QUERY = `
  query MingoApprovalRules {
    toolApprovalRules(filter: { enabled: true }) { ${APPROVAL_RULE_FIELDS} }
  }
`;
const LEGACY_APPROVAL_RULES_QUERY = `
  query MingoApprovalRulesLegacy {
    toolApprovalRules { ${APPROVAL_RULE_FIELDS} }
  }
`;
const UNKNOWN_APPROVAL_RULES_FILTER =
  /UnknownArgument@\[toolApprovalRules\].*'filter'|Unknown argument "filter" on field "Query\.toolApprovalRules"/;
const DISABLE_APPROVAL_RULE = `
  mutation DisableMingoApprovalRule($input: DisableToolApprovalRuleInput!) {
    disableToolApprovalRule(input: $input) {
      rule { ${APPROVAL_RULE_FIELDS} }
      userErrors { code message }
    }
  }
`;

export const approvalRulesQueryKey = [...memoryQueryKeys.all, 'approval-rules'] as const;

export async function fetchApprovalRules(signal?: AbortSignal): Promise<ApprovalRule[]> {
  try {
    const data = await memoryGraphql<{ toolApprovalRules: ApprovalRule[] }>(APPROVAL_RULES_QUERY, {}, signal);
    return data.toolApprovalRules;
  } catch (error) {
    if (!(error instanceof Error) || !UNKNOWN_APPROVAL_RULES_FILTER.test(error.message)) throw error;
  }

  const data = await memoryGraphql<{ toolApprovalRules: ApprovalRule[] }>(LEGACY_APPROVAL_RULES_QUERY, {}, signal);
  return data.toolApprovalRules.filter(rule => rule.enabled);
}

export async function disableApprovalRule(id: string): Promise<void> {
  const data = await memoryGraphql<{
    disableToolApprovalRule: { rule: ApprovalRule | null; userErrors: { code: string | null; message: string }[] };
  }>(DISABLE_APPROVAL_RULE, { input: { ruleId: id } });
  const result = data.disableToolApprovalRule;
  const [error] = result.userErrors;
  if (error) throw new MemoryWriteError(error.message, error.code);
  if (!result.rule || result.rule.enabled) throw new Error('Approval rule was not disabled.');
}
