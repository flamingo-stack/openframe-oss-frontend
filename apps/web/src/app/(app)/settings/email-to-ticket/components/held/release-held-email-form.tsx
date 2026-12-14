'use client';
'use no memo';

import {
  Autocomplete,
  Button,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { avatarStartAdornment, renderAvatarOption } from '@/app/(app)/tickets/components/avatar-autocomplete';
import { type AvatarOption, useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import {
  type HeldEmailRow,
  heldEmailSender,
  keepsRequesterOnCustomerChange,
  needsRequester,
  NO_SUBJECT,
} from './held-email-row';
import type { ReleaseInput } from './use-held-email-actions';
import { type RequesterOption, useRequesterOptions } from './use-requester-options';

const releaseSchema = (requesterNeeded: boolean) =>
  z.object({
    organizationId: z.string({ error: 'Pick the customer' }).min(1, 'Pick the customer'),
    requesterAccountId: z
      .string()
      .nullable()
      .refine(value => !requesterNeeded || !!value, 'Pick the requester: no sender address was found in the email.'),
  });

type ReleaseFormData = z.infer<ReturnType<typeof releaseSchema>>;

/** The picked option kept in the list: a search page holds one page of options, the pick keeps its label. */
function withOption<T extends { value: string }>(options: T[], pinned: T | null): T[] {
  if (!pinned || options.some(option => option.value === pinned.value)) return options;
  return [pinned, ...options];
}

export interface ReleaseHeldEmailFormProps {
  email: HeldEmailRow;
  onClose: () => void;
  /** The release; a refusal it returns is shown beside the fields. */
  onRelease: (input: ReleaseInput) => Promise<{ message: string; gone: boolean } | null>;
  releasing: boolean;
}

/**
 * The Create Ticket form of one held email (`ReleaseHeldEmailDialog`): the customer, the requester from that customer's
 * directory (optional while the sender's address can stand in for one), and a refusal the server answered with. Keyed by
 * the email, so a new one starts clean.
 */
export function ReleaseHeldEmailForm({ email, onClose, onRelease, releasing }: ReleaseHeldEmailFormProps) {
  const suggested = email.suggestedPerson ?? null;
  const suggestedCustomer: AvatarOption | null = suggested?.organization
    ? { value: suggested.organization.id, label: suggested.organization.name }
    : null;
  const suggestedRequester: RequesterOption | null = suggested
    ? { value: suggested.accountId, label: suggested.displayName, description: suggested.email ?? undefined }
    : null;
  const sender = heldEmailSender(email);
  const requesterNeeded = needsRequester(email);

  const form = useForm<ReleaseFormData>({
    resolver: zodResolver(releaseSchema(requesterNeeded)),
    defaultValues: {
      organizationId: suggestedCustomer?.value ?? '',
      requesterAccountId: suggestedRequester?.value ?? null,
    },
  });
  const [refusal, setRefusal] = useState<string | null>(null);

  const [customerSearch, setCustomerSearch] = useState('');
  const customerOptions = useOrganizationOptions(useDebounce(customerSearch, 300));
  const [pickedCustomer, setPickedCustomer] = useState<AvatarOption | null>(suggestedCustomer);
  const customerList = withOption(customerOptions.options, pickedCustomer);

  const organizationId = useWatch({ control: form.control, name: 'organizationId' });
  const [requesterSearch, setRequesterSearch] = useState('');
  const requesterOptions = useRequesterOptions(organizationId || null, useDebounce(requesterSearch, 300));
  const [pickedRequester, setPickedRequester] = useState<RequesterOption | null>(suggestedRequester);
  // A suggested person with no customer is never found by the search of the customer picked: they stay in the list.
  const requesterList = withOption(
    withOption(requesterOptions.options, pickedRequester),
    suggestedCustomer ? null : suggestedRequester,
  );
  const requesterMissing = !!form.formState.errors.requesterAccountId;

  const submit = form.handleSubmit(async data => {
    setRefusal(null);
    const error = await onRelease({
      heldEmailId: email.id,
      organizationId: data.organizationId,
      requesterAccountId: data.requesterAccountId,
    });
    if (!error || error.gone) {
      onClose();
      return;
    }
    setRefusal(error.message);
  });

  return (
    <form onSubmit={submit} className="contents">
      <ModalV2Header>
        <ModalV2Title>Create Ticket</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <div className="flex min-w-0 flex-col">
          <p className="break-words text-ods-text-primary text-h4">{email.subject || NO_SUBJECT}</p>
          <p className="break-words text-ods-text-secondary text-h6">
            {`${sender ? `From ${sender}` : 'No sender address'}. The ticket takes the mailbox's default status and assignee.`}
          </p>
        </div>
        <Controller
          name="organizationId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Autocomplete
              label="Customer"
              labelVariant="large"
              options={customerList}
              value={field.value || null}
              onChange={value => {
                setPickedCustomer(customerList.find(option => option.value === value) ?? null);
                field.onChange(value ?? '');
                // Who asked is picked from the customer's people: a new customer starts it over, unless they were
                // suggested without one.
                if (keepsRequesterOnCustomerChange(email, form.getValues('requesterAccountId'))) return;
                setPickedRequester(null);
                form.setValue('requesterAccountId', null);
              }}
              onInputChange={setCustomerSearch}
              placeholder="Select Customer"
              loading={customerOptions.isLoading}
              disabled={releasing}
              disableClientFilter
              error={fieldState.error?.message}
              invalid={!!fieldState.error}
              startAdornment={avatarStartAdornment(
                customerList.find(option => option.value === field.value),
                'square',
              )}
              renderOption={renderAvatarOption('square')}
            />
          )}
        />
        <Controller
          name="requesterAccountId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Autocomplete
              label={requesterNeeded ? 'Requester' : 'Requester (optional)'}
              labelVariant="large"
              options={requesterList}
              value={field.value}
              onChange={value => {
                setPickedRequester(requesterList.find(option => option.value === value) ?? null);
                field.onChange(value ?? null);
              }}
              onInputChange={setRequesterSearch}
              placeholder={organizationId ? 'Select Person' : 'Select the customer first'}
              loading={requesterOptions.isLoading}
              disabled={releasing || !organizationId}
              disableClientFilter
              error={fieldState.error?.message}
              invalid={!!fieldState.error}
            />
          )}
        />
        {/* The field's own error hangs in the space the hint is pulled up into: one of them at a time. */}
        {requesterOptions.error && (
          <p
            role="alert"
            className={cn('text-ods-error text-h6', !requesterMissing && '-mt-[var(--spacing-system-m)]')}
          >
            Requester search failed. {requesterOptions.error}
          </p>
        )}
        {!requesterOptions.error && !requesterMissing && (
          <p className="-mt-[var(--spacing-system-m)] text-ods-text-secondary text-h6">
            {requesterNeeded
              ? "No sender address was found in the email: the requester's address is used instead."
              : "No requester: the sender's address stands in for one."}
          </p>
        )}
        {/* Announced as it appears: the refusal is the answer to the button just pressed. */}
        {refusal && (
          <p role="alert" className="text-ods-error text-h6">
            {refusal}
          </p>
        )}
      </ModalV2Content>
      <ModalV2Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={releasing} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" variant="accent" loading={releasing} className="flex-1">
          Create Ticket
        </Button>
      </ModalV2Footer>
    </form>
  );
}
