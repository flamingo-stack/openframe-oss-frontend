import type { RememberApprovalPreview, RememberRuleConflict } from '../api/memory-chat-api';

/** The one saved rule a REPLACEMENT replaces: the only conflict, else the only undetermined one. Null when ambiguous. */
export function replacementTarget({
  conflicts,
}: Pick<RememberApprovalPreview, 'conflicts'>): RememberRuleConflict | null {
  if (conflicts.length === 1) return conflicts[0];
  const undetermined = conflicts.filter(conflict => conflict.effectiveRule === 'UNDETERMINED');
  return undetermined.length === 1 ? undetermined[0] : null;
}
