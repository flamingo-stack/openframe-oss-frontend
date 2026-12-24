'use client';
'use no memo';

import { Button, Input, Label, ModalV2Title, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useCustomerScopeGate } from '@/app/hooks/use-permission-gate';
import { getErrorMessage } from '@/lib/handle-api-error';
import type { CreatedApiKey, NewApiKey } from '../hooks/use-api-keys';
import { type CustomerOption, type GrantableRole, useGrantableAccess } from '../hooks/use-grantable-access';
import {
  accessProblems,
  accessRequest,
  type KeyAccessOffer,
  keyAccessOffer,
  withdrawnAccess,
} from '../utils/api-key-access';
import { type ApiKeyLifetime, DEFAULT_API_KEY_LIFETIME, expiryAfter } from '../utils/api-key-expiry';
import { ApiKeyAccessFields } from './api-key-access-fields';
import { ApiKeyExpiryDateField } from './api-key-expiry-date-field';
import { ApiKeyExpiryPicker } from './api-key-expiry-picker';

interface CreateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The backend runs roles: a new key has to say when it expires, and no key lives over a year. */
  rolesOn: boolean;
  /** Roles are drawn (`useRolesGate`): the key may get a role and customers of its own. */
  picksAccess: boolean;
  create: (data: NewApiKey) => Promise<CreatedApiKey>;
  /** The key exists: closes the dialog and shows the secret. */
  onCreated: (created: CreatedApiKey) => void;
}

/** The form's check, over what may be given now: the resolver is made anew on every render. */
function createKeySchema(offer: KeyAccessOffer | null) {
  return z
    .object({
      name: z.string().trim().min(1, 'Name the key'),
      description: z.string().trim(),
      /** Roles off: any moment, or none. */
      expiresAt: z.string(),
      /** Roles on. */
      lifetime: z.custom<ApiKeyLifetime>(),
      role: z.custom<GrantableRole | null>(),
      customers: z.custom<CustomerOption[] | null>(),
    })
    .superRefine((values, ctx) => {
      if (!offer) return;
      const problems = accessProblems(values, offer);
      if (problems.role) ctx.addIssue({ code: 'custom', path: ['role'], message: problems.role });
      if (problems.customers) ctx.addIssue({ code: 'custom', path: ['customers'], message: problems.customers });
    });
}

export type CreateKeyValues = z.infer<ReturnType<typeof createKeySchema>>;

/** One form for each opening: closing keeps the old one on screen through the animation, opening starts an empty one. */
export function CreateApiKeyModal(props: CreateApiKeyModalProps) {
  const [opening, setOpening] = useState({ count: 0, isOpen: false });
  if (opening.isOpen !== props.isOpen) {
    setOpening({ count: opening.count + (props.isOpen ? 1 : 0), isOpen: props.isOpen });
  }
  if (opening.count === 0) return null;
  return <CreateApiKeyForm key={opening.count} {...props} />;
}

function CreateApiKeyForm({ isOpen, onClose, rolesOn, picksAccess, create, onCreated }: CreateApiKeyModalProps) {
  const id = useId();
  const { toast } = useToast();
  const scopeOn = useCustomerScopeGate() === 'on';
  const grantable = useGrantableAccess(picksAccess, 'network-only');
  const offer = picksAccess && grantable.access ? keyAccessOffer(grantable.access, scopeOn) : null;

  const form = useForm<CreateKeyValues>({
    resolver: zodResolver(createKeySchema(offer)),
    defaultValues: {
      name: '',
      description: '',
      expiresAt: '',
      lifetime: DEFAULT_API_KEY_LIFETIME,
      role: null,
      customers: null,
    },
  });
  const { errors, isSubmitting, submitCount } = form.formState;
  const [name, role, customers] = form.watch(['name', 'role', 'customers']);
  const choice = { role, customers };
  const withdrawn = offer ? withdrawnAccess(choice, offer) : {};
  const problems = {
    role: withdrawn.role ?? errors.role?.message,
    customers: withdrawn.customers ?? errors.customers?.message,
  };

  // The marked field may be scrolled out of the dialog: without this, a refused press on Create looks like nothing.
  const accessFields = useRef<HTMLDivElement>(null);
  const isMarked = Boolean(problems.role || problems.customers);
  useEffect(() => {
    if (isMarked) accessFields.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
  }, [isMarked, submitCount]);

  const submit = form.handleSubmit(async values => {
    try {
      const created = await create({
        name: values.name,
        description: values.description,
        expiresAt: rolesOn
          ? expiryAfter(values.lifetime, Date.now())
          : values.expiresAt
            ? new Date(values.expiresAt).toISOString()
            : null,
        ...accessRequest(values, offer),
      });
      toast({ title: 'API Key created', description: created.apiKey.name, variant: 'success' });
      onCreated(created);
    } catch (error) {
      toast({ title: 'Create failed', description: getErrorMessage(error), variant: 'destructive' });
      // The refusal may mean that the person may give less than the form offered: what they picked stays, marked.
      if (picksAccess) void grantable.refetch();
    }
  });

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>Create API Key</ModalV2Title>
          <p className="mt-1 text-ods-text-secondary text-h6">Create a new API key for authentication</p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!name.trim() || isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Create API Key'}
          </Button>
        </>
      }
    >
      {/* No <form>: Enter in the name must not create a key before the role and customers are picked. */}
      <div className="space-y-2">
        <Label variant="large" htmlFor={`${id}-name`}>
          API Key Name *
        </Label>
        <Input id={`${id}-name`} placeholder="Enter Name Here" className="bg-ods-card" {...form.register('name')} />
      </div>
      <div className="space-y-2">
        <Label variant="large" htmlFor={`${id}-description`}>
          Description
        </Label>
        <Textarea
          id={`${id}-description`}
          placeholder="Enter Description Here"
          rows={4}
          className="bg-ods-card"
          {...form.register('description')}
        />
      </div>
      {rolesOn ? (
        <Controller
          name="lifetime"
          control={form.control}
          render={({ field }) => (
            <ApiKeyExpiryPicker value={field.value} onChange={field.onChange} disabled={isSubmitting} />
          )}
        />
      ) : (
        <Controller
          name="expiresAt"
          control={form.control}
          render={({ field }) => (
            <ApiKeyExpiryDateField value={field.value} onChange={field.onChange} optional error={null} />
          )}
        />
      )}
      {picksAccess && (
        <div ref={accessFields} className="flex flex-col gap-[var(--spacing-system-l)]">
          <ApiKeyAccessFields
            choice={choice}
            onRoleChange={next => form.setValue('role', next, { shouldValidate: form.formState.isSubmitted })}
            onCustomersChange={next => form.setValue('customers', next, { shouldValidate: form.formState.isSubmitted })}
            offer={offer}
            read={grantable}
            errors={problems}
            disabled={isSubmitting}
          />
        </div>
      )}
    </SimpleModal>
  );
}
