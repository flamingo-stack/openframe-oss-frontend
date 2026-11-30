'use client';
'use no memo';

import {
  Autocomplete,
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { avatarStartAdornment, renderAvatarOption } from '@/app/(app)/tickets/components/avatar-autocomplete';
import { type AvatarOption, useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { type HeldEmailRow, heldEmailSender, NO_SUBJECT } from './held-email-row';
import type { ReleaseInput } from './use-held-email-actions';
import { type RequesterOption, useRequesterOptions } from './use-requester-options';

const releaseSchema = z.object({
  organizationId: z.string({ error: 'Pick the customer' }).min(1, 'Pick the customer'),
  requesterAccountId: z.string().nullable(),
});

type ReleaseFormData = z.infer<typeof releaseSchema>;

/** The picked option kept in the list: a search page holds one page of options, the pick keeps its label. */
function withOption<T extends { value: string }>(options: T[], pinned: T | null): T[] {
  if (!pinned || options.some(option => option.value === pinned.value)) return options;
  return [pinned, ...options];
}

interface ReleaseHeldEmailDialogProps {
  /** The held email to create a ticket from; null: closed. */
  email: HeldEmailRow | null;
  onClose: () => void;
  /** The release; a refusal it returns is shown beside the fields. */
  onRelease: (input: ReleaseInput) => Promise<{ message: string; gone: boolean } | null>;
  releasing: boolean;
}

/**
 * Create Ticket from a held email (contract part D, F72, F73): the customer the ticket goes to and, when the person is
 * in the customer's directory, who asked. The suggested person ("Create as {person}") and their customer are picked
 * already. The ticket takes the mailbox's default status and assignee. Not drawn in Figma: built from the design
 * system's modal and pickers.
 */
export function ReleaseHeldEmailDialog({ email, onClose, onRelease, releasing }: ReleaseHeldEmailDialogProps) {
  return (
    <ModalV2 isOpen={!!email} onClose={onClose} className="text-left md:max-w-[600px]">
      {email && (
        <ReleaseHeldEmailForm
          key={email.id}
          email={email}
          onClose={onClose}
          onRelease={onRelease}
          releasing={releasing}
        />
      )}
    </ModalV2>
  );
}

function ReleaseHeldEmailForm({
  email,
  onClose,
  onRelease,
  releasing,
}: ReleaseHeldEmailDialogProps & { email: HeldEmailRow }) {
  const suggested = email.suggestedPerson ?? null;
  const suggestedCustomer: AvatarOption | null = suggested?.organization
    ? { value: suggested.organization.id, label: suggested.organization.name }
    : null;
  const suggestedRequester: RequesterOption | null =
    suggested && suggestedCustomer
      ? { value: suggested.accountId, label: suggested.displayName, description: suggested.email ?? undefined }
      : null;

  const form = useForm<ReleaseFormData>({
    resolver: zodResolver(releaseSchema),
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
  const requesterList = withOption(requesterOptions.options, pickedRequester);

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
          <p className="break-words text-ods-text-primary text-h4">{email.subject ?? NO_SUBJECT}</p>
          <p className="break-words text-ods-text-secondary text-h6">
            {`From ${heldEmailSender(email)}. The ticket takes the mailbox's default status and assignee.`}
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
                // Who asked is picked from the customer's people: a new customer starts it over.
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
          render={({ field }) => (
            <Autocomplete
              label="Requester (optional)"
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
            />
          )}
        />
        <p className="-mt-[var(--spacing-system-m)] text-ods-text-secondary text-h6">
          No requester: the sender&apos;s address stands in for one.
        </p>
        {refusal && <p className="text-ods-error text-h6">{refusal}</p>}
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
