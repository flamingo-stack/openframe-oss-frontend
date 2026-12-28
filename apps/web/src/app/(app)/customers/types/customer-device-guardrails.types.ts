import { z } from 'zod';
import {
  REMOTE_ACCESS_MODE_META,
  REMOTE_ACCESS_MODES,
  type RemoteAccessMode,
} from '@/app/(app)/devices/types/remote-access';

/** The labels of the customer's device guardrails, on the details tab and on the edit page. */
export const DEVICE_GUARDRAIL_LABEL = {
  permission: 'Remote Access Permission',
  lockScreenMessage: 'Lock Screen Message',
} as const;

/** Their names inside a sentence. */
export const DEVICE_GUARDRAIL_NAME = {
  permission: 'remote access permission',
  lockScreenMessage: 'lock screen message',
} as const;

/** The permission select's first choice: no mode of the customer's own, the tenant's applies. */
export const TENANT_DEFAULT = 'TENANT_DEFAULT';
export const CUSTOMER_PERMISSION_CHOICES = [TENANT_DEFAULT, ...REMOTE_ACCESS_MODES] as const;
export type CustomerPermissionChoice = (typeof CUSTOMER_PERMISSION_CHOICES)[number];

/** Select label of a choice; Default names the mode it resolves to once that is known. */
export function customerPermissionLabel(choice: CustomerPermissionChoice, tenantMode?: RemoteAccessMode): string {
  if (choice !== TENANT_DEFAULT) return REMOTE_ACCESS_MODE_META[choice].label;
  return tenantMode ? `Default (${REMOTE_ACCESS_MODE_META[tenantMode].label})` : 'Default';
}

export function customerPermissionDescription(choice: CustomerPermissionChoice): string {
  return choice === TENANT_DEFAULT
    ? 'Follows the default device guardrails'
    : REMOTE_ACCESS_MODE_META[choice].description;
}

export const LOCK_SCREEN_MESSAGE_MAX_LENGTH = 240;

// The backend counts Unicode code points, so an emoji is one; a string's `length` (and a field's `maxLength`) counts
// it as two.
const codePoints = (text: string) => Array.from(text);

/** What the backend refuses: a control character other than a line break, or half of a surrogate pair. */
function isRefusedCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f);
  const isLoneSurrogate = code >= 0xd800 && code <= 0xdfff;
  return (isControl && character !== '\n') || isLoneSurrogate;
}

export const customerDeviceGuardrailsSchema = z.object({
  permission: z.enum(CUSTOMER_PERMISSION_CHOICES),
  lockScreenMessage: z
    .string()
    .refine(
      text => codePoints(text).length <= LOCK_SCREEN_MESSAGE_MAX_LENGTH,
      `Lock screen message must be at most ${LOCK_SCREEN_MESSAGE_MAX_LENGTH} characters`,
    )
    .refine(
      text => !codePoints(text).some(isRefusedCharacter),
      "Lock screen message can't have tabs or other control characters",
    ),
});

export type CustomerDeviceGuardrailsFormValues = z.infer<typeof customerDeviceGuardrailsSchema>;
