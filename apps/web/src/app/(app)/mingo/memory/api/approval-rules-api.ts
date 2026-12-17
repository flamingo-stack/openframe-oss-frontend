import { type MemoryOrganization, memoryGraphql, memoryQueryKeys, MemoryWriteError } from './memory-api';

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
    toolApprovalRules { ${APPROVAL_RULE_FIELDS} }
  }
`;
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
  const data = await memoryGraphql<{ toolApprovalRules: ApprovalRule[] }>(APPROVAL_RULES_QUERY, {}, signal);
  return data.toolApprovalRules;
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
