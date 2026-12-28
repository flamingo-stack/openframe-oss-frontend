import type { useDismissDuplicateMutation$data } from '@/__generated__/useDismissDuplicateMutation.graphql';
import type { useMarkAccountAsPersonMutation$data } from '@/__generated__/useMarkAccountAsPersonMutation.graphql';
import type { useMarkNotAPersonMutation$data } from '@/__generated__/useMarkNotAPersonMutation.graphql';
import type { useUnlinkAccountMutation$data } from '@/__generated__/useUnlinkAccountMutation.graphql';
import { presentationFor } from '@/lib/exhaustive-map';
import { linkedSystemName } from './profile-presentation';
import { PROFILE_FOLDED_MESSAGE, PROFILE_NOT_FOUND_MESSAGE } from './refusal-messages';

/**
 * The words of the decisions on client identity (CONTRACT.md 0.12 §1 and §4): Not the same person, Mark as a Person,
 * Not a person and Unlink. The messages are design's (Figma "IAM 20261225", 10.1); DUPLICATE_NOT_FOUND, which 10.1 does
 * not hold, is the contract's.
 */

/** One refusal of a decision: the schema's `UserError`, as each decision mutation's `userErrors` selects it. */
type DecisionUserError = Pick<
  | useDismissDuplicateMutation$data['dismissPossibleDuplicate']['userErrors'][number]
  | useMarkAccountAsPersonMutation$data['markAccountAsPerson']['userErrors'][number]
  | useMarkNotAPersonMutation$data['markProfileNotAPerson']['userErrors'][number]
  | useUnlinkAccountMutation$data['unlinkDirectoryAccount']['userErrors'][number],
  'code' | 'message'
>;

/** By code; `directory` is the account's, "Microsoft 365", or "the directory" where the caller does not know it. */
const DECISION_ERROR_MESSAGES = {
  DUPLICATE_NOT_FOUND: () => 'Someone already decided this.',
  ACCOUNT_NOT_FOUND: (directory: string) => `This account no longer exists in ${directory}.`,
  ACCOUNT_ALREADY_LINKED: () => 'This account already belongs to a person.',
  ACCOUNT_DEPROVISIONED: (directory: string) => `This account was deleted in ${directory}.`,
  PROFILE_NOT_FOUND: () => PROFILE_NOT_FOUND_MESSAGE,
  NOT_A_CONTACT: () => "You can't do this for this person. Refresh the page.",
  LINKED_ACCOUNT_NOT_FOUND: () => 'This account is already unlinked.',
  PROFILE_FOLDED: () => PROFILE_FOLDED_MESSAGE,
} as const;

/**
 * The refusals that mean another technician decided first (CONTRACT.md 0.12 §4, "Two technicians at once"): the pair
 * was dismissed, the account was made a person, the link was unlinked. The screen then shows what is true now.
 */
const ALREADY_DECIDED_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_NOT_FOUND',
  'ACCOUNT_ALREADY_LINKED',
  'LINKED_ACCOUNT_NOT_FOUND',
]);

export const ALREADY_DECIDED_TITLE = 'Already decided';

/**
 * The words for one refusal: design's message for its code, the API's own for a code this build does not know. `system`
 * is the directory of the account the decision was about.
 */
export function decisionErrorMessage(error: DecisionUserError, system?: string): string {
  const message = presentationFor(DECISION_ERROR_MESSAGES, error.code);
  if (message) return message(system ? linkedSystemName(system) : 'the directory');
  return error.message || 'Try again in a moment.';
}

/** Every refusal's words, each once. */
export function decisionErrorsDescription(errors: readonly DecisionUserError[], system?: string): string {
  return [...new Set(errors.map(error => decisionErrorMessage(error, system)))].join(' ');
}

/** Whether the refusals say another technician already made this decision. */
export function isAlreadyDecided(errors: readonly DecisionUserError[]): boolean {
  return errors.some(error => ALREADY_DECIDED_CODES.has(error.code));
}

/**
 * The toast of a refused decision: "Already decided" (information, not a failure) when another technician got there
 * first, the action's failure otherwise. Each refusal's message is the description.
 */
export function decisionRefusalToast(
  failedTitle: string,
  errors: readonly DecisionUserError[],
  system?: string,
): { title: string; description: string; variant: 'info' | 'destructive' } {
  const decided = isAlreadyDecided(errors);
  return {
    title: decided ? ALREADY_DECIDED_TITLE : failedTitle,
    description: decisionErrorsDescription(errors, system),
    variant: decided ? 'info' : 'destructive',
  };
}
