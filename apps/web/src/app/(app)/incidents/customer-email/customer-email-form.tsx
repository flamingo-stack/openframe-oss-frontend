'use client';
'use no memo';

// The Email Customer form (CU-17tkuw6fwgt): its schema, what it opens with, and its two parts, From and To from where
// the email can go and Subject and Text from the draft.

import {
  Autocomplete,
  type AutocompleteOption,
  Input,
  LoadingWhen,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller } from 'react-hook-form';
import { z } from 'zod';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { formatCount } from '@/lib/format-number';
import type { CustomerEmailDraft, CustomerEmailOptions, CustomerEmailRecipient } from './customer-email-api';

/** `SendIncidentCustomerEmailInput`'s limits. */
const MAX_RECIPIENTS = 20;
const SUBJECT_MAX_CHARS = 200;
const TEXT_MAX_CHARS = 10_000;

export const customerEmailFormSchema = z.object({
  mailboxId: z.string(),
  to: z.array(z.string()).min(1, 'Choose who gets the email.').max(MAX_RECIPIENTS),
  subject: z
    .string()
    .refine(value => value.trim().length > 0, 'Write a subject.')
    .refine(value => value.length <= SUBJECT_MAX_CHARS, `Up to ${SUBJECT_MAX_CHARS} characters.`),
  text: z
    .string()
    .refine(value => value.trim().length > 0, 'Write the email.')
    .refine(value => value.length <= TEXT_MAX_CHARS, `Up to ${TEXT_MAX_CHARS.toLocaleString('en-US')} characters.`),
});

export type CustomerEmailForm = z.infer<typeof customerEmailFormSchema>;

/** A contact as the To list shows it: the name, then the title and the address under it. */
function recipientOption({ address, name, title }: CustomerEmailRecipient): AutocompleteOption {
  const description = [title, name ? address : null].filter(Boolean).join(' · ');
  return { value: address, label: name ?? address, description: description || undefined };
}

/** What the form opens with: the suggested mailbox and contacts, the draft. Empty for a part still being read. */
export function seededForm(
  options: CustomerEmailOptions | undefined,
  draft: CustomerEmailDraft | undefined,
): CustomerEmailForm {
  const mailbox = options?.mailboxes.find(entry => entry.canSend && entry.suggested);
  const to = options?.recipients.filter(recipient => recipient.suggested).map(recipient => recipient.address) ?? [];
  return {
    mailboxId: mailbox?.id ?? '',
    to: to.slice(0, MAX_RECIPIENTS),
    subject: draft?.subject ?? '',
    text: draft?.text ?? '',
  };
}

function CharacterCount({ count, max }: { count: number; max: number }) {
  return (
    <p className={`text-right text-h6 ${count > max ? 'text-ods-error' : 'text-ods-text-secondary'}`}>
      {formatCount(count)}/{formatCount(max)}
    </p>
  );
}

interface FieldsProps {
  control: Control<CustomerEmailForm>;
  disabled: boolean;
  /** The part is still being read: its fields draw their skeletons. */
  loading: boolean;
}

/**
 * From, when `choosesMailbox` (every mailbox listed in the server's order, those that cannot send greyed), and To,
 * the customer's contacts.
 */
export function RouteFields({
  control,
  options,
  choosesMailbox,
  disabled,
  loading,
}: FieldsProps & { options: CustomerEmailOptions | undefined; choosesMailbox: boolean }) {
  return (
    <>
      {choosesMailbox && (
        <Controller
          name="mailboxId"
          control={control}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
              <SelectTrigger label="From" labelVariant="large">
                <SelectValue placeholder="Choose a mailbox" />
              </SelectTrigger>
              <SelectContent>
                {options?.mailboxes.map(mailbox => (
                  <SelectItem key={mailbox.id} value={mailbox.id} disabled={!mailbox.canSend}>
                    {mailbox.address}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      )}
      <Controller
        name="to"
        control={control}
        render={({ field, fieldState }) => (
          <Autocomplete
            multiple
            label="To"
            labelVariant="large"
            placeholder="Choose contacts"
            options={options?.recipients.map(recipientOption) ?? []}
            value={field.value}
            onChange={field.onChange}
            maxItems={MAX_RECIPIENTS}
            disabled={disabled}
            fieldLoading={loading}
            error={fieldState.error?.message}
          />
        )}
      />
    </>
  );
}

/**
 * Subject and Text, with their skeletons while the draft is written and a count against each limit. Controlled, never
 * `register`: react-hook-form reads a disabled registered input as no value.
 */
export function DraftFields({
  control,
  disabled,
  loading,
  failed,
  onRetry,
}: FieldsProps & { failed: boolean; onRetry: () => void }) {
  return (
    <LoadingWhen loading={loading} label="Writing the draft">
      <div className="flex flex-col gap-[var(--spacing-system-m)]">
        {failed && (
          <SectionLoadError message="Couldn't write the draft. Write the email here or try again." onRetry={onRetry} />
        )}
        <Controller
          name="subject"
          control={control}
          render={({ field: { value, onChange, onBlur, name }, fieldState }) => (
            // The count shares the row the field's message takes, right under the field.
            <div className="flex flex-col">
              <Input
                label="Subject"
                labelVariant="large"
                name={name}
                value={value}
                onChange={onChange}
                onBlur={onBlur}
                disabled={disabled}
                error={fieldState.error?.message}
              />
              <CharacterCount count={value.length} max={SUBJECT_MAX_CHARS} />
            </div>
          )}
        />
        <Controller
          name="text"
          control={control}
          render={({ field: { value, onChange, onBlur, name }, fieldState }) => (
            <div className="flex flex-col">
              <Textarea
                label="Text"
                labelVariant="large"
                name={name}
                value={value}
                onChange={onChange}
                onBlur={onBlur}
                rows={12}
                disabled={disabled}
                error={fieldState.error?.message}
              />
              <CharacterCount count={value.length} max={TEXT_MAX_CHARS} />
            </div>
          )}
        />
      </div>
    </LoadingWhen>
  );
}
