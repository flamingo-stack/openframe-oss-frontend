import { z } from 'zod';
import type { CustomerOption, GrantableRole } from '../../hooks/use-grantable-access';
import { EMAIL_PATTERN } from './invite-refusals';

/** The Add Users form with roles on: an empty row is skipped, the role and customers are one choice for everyone. */
export const inviteSchema = z.object({
  rows: z.array(
    z.object({
      email: z
        .string()
        .trim()
        .refine(email => email === '' || EMAIL_PATTERN.test(email), 'Enter an email address'),
    }),
  ),
  /** null: the workspace's default for new people. */
  role: z.custom<GrantableRole | null>(),
  customers: z.custom<CustomerOption[] | null>(),
});

export type InviteValues = z.infer<typeof inviteSchema>;

export const EMPTY_INVITE: InviteValues = { rows: [{ email: '' }], role: null, customers: null };
