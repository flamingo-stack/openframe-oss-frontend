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
  RadioGroupBlock,
  Textarea,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { rawIdOfType } from '@/lib/relay-id';
import type { MemoryEntry } from '../api/memory-api';
import { useMemoryMutations } from '../hooks/use-memory-mutations';
import {
  isShared,
  PICKABLE_SCOPES,
  type PickableScope,
  SCOPE_AUDIENCE,
  scopeLabel,
  sharedAudience,
} from '../utils/memory-presentation';
import { MemoryHistory } from './memory-history';

/** The most customers one rule may name; the picker's list shows the first 50 matches of a search. */
const MAX_CUSTOMERS = 50;

const factSchema = z
  .object({
    text: z.string().trim().min(1, 'Write the fact.').max(2000, 'Keep it under 2,000 characters.'),
    scope: z.enum(PICKABLE_SCOPES),
    organizationIds: z.array(z.string()),
  })
  .refine(values => values.scope !== 'CUSTOMER' || values.organizationIds.length > 0, {
    message: 'Pick at least one customer.',
    path: ['organizationIds'],
  });

type FactValues = z.infer<typeof factSchema>;

const SCOPE_OPTIONS = PICKABLE_SCOPES.map(scope => ({
  value: scope,
  label: scopeLabel(scope),
  description: SCOPE_AUDIENCE[scope],
}));

export type MemoryFactModalMode = 'add' | 'edit' | 'promote';

const TITLES: Record<MemoryFactModalMode, string> = { add: 'Add Rule', edit: 'Edit Fact', promote: 'Make It a Rule' };
const SUBMIT_LABELS: Record<MemoryFactModalMode, string> = { add: 'Add Rule', edit: 'Save', promote: 'Make It a Rule' };

interface MemoryFactModalProps {
  mode: MemoryFactModalMode;
  /** The fact edited or promoted; absent for Add Rule. */
  entry?: MemoryEntry;
  /** Add Rule from a customer's page: the layer starts as that customer. */
  defaultOrganization?: { id: string; name: string | null };
  customerNames?: ReadonlyMap<string, string>;
  isOpen: boolean;
  onClose: () => void;
}

function defaultValues(
  mode: MemoryFactModalMode,
  entry: MemoryEntry | undefined,
  organization: MemoryFactModalProps['defaultOrganization'],
): FactValues {
  if (!entry) {
    return organization
      ? { text: '', scope: 'CUSTOMER', organizationIds: [rawIdOfType('Organization', organization.id)] }
      : { text: '', scope: 'TENANT', organizationIds: [] };
  }
  const scope: PickableScope = entry.scope.kind === 'SESSION' ? 'PERSONAL' : entry.scope.kind;
  // A note the analyzer flags as a rule comes with the wording it suggests.
  const text = mode === 'promote' && entry.candidate ? entry.candidate.suggestedText : entry.text;
  return { text, scope, organizationIds: entry.scope.organizationIds.map(id => rawIdOfType('Organization', id)) };
}

function storedCustomerOptions(
  entry: MemoryEntry | undefined,
  organization: MemoryFactModalProps['defaultOrganization'],
) {
  const savedId = entry?.scope.organizationIds[0];
  return [
    ...(organization?.name ? [{ value: rawIdOfType('Organization', organization.id), label: organization.name }] : []),
    ...(savedId && entry?.scope.organizationName
      ? [{ value: rawIdOfType('Organization', savedId), label: entry.scope.organizationName }]
      : []),
  ];
}

function selectedCustomerOptions(
  ids: string[],
  options: ReturnType<typeof useOrganizationOptions>['options'],
  known: ReturnType<typeof storedCustomerOptions>,
  names?: ReadonlyMap<string, string>,
) {
  return ids.map(
    id =>
      options.find(option => option.value === id) ??
      known.find(option => option.value === id) ?? { value: id, label: names?.get(id) ?? 'Customer' },
  );
}

/**
 * Add Rule, Edit and Make It a Rule (brief 5.2): the wording, who recalls it (Personal · Customers · Workspace, with the
 * customers it names), and on an existing fact its history. A person adds rules only: notes are Mingo's. Saving a shared
 * fact says whose Mingo it changes. The page is the deliberate act, so there is no approval step.
 */
export function MemoryFactModal(props: MemoryFactModalProps) {
  const { mode, entry, defaultOrganization, customerNames, isOpen, onClose } = props;
  const { toast } = useToast();
  const { create, update, promote } = useMemoryMutations();
  const [requestId] = useState(() => crypto.randomUUID());
  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedSearch = useDebounce(customerSearch, 300);
  const { options: customerOptions, isLoading: customersLoading } = useOrganizationOptions(debouncedSearch, isOpen);

  const form = useForm<FactValues>({
    resolver: zodResolver(factSchema),
    defaultValues: defaultValues(mode, entry, defaultOrganization),
  });
  const scope = form.watch('scope');
  const organizationIds = form.watch('organizationIds');

  const selectedCustomers = selectedCustomerOptions(
    organizationIds,
    customerOptions,
    storedCustomerOptions(entry, defaultOrganization),
    customerNames,
  );

  const pending = create.isPending || update.isPending || promote.isPending;

  const submit = form.handleSubmit(
    values => {
      const content = {
        text: values.text.trim(),
        targets: entry ? entry.targets : [],
        scope: { kind: values.scope, organizationIds: values.scope === 'CUSTOMER' ? values.organizationIds : [] },
      };
      const done = { onSuccess: onClose };
      if (mode === 'add') create.mutate({ content, requestId }, done);
      else if (entry && mode === 'promote') promote.mutate({ entry, content }, done);
      else if (entry) update.mutate({ entry, content }, done);
    },
    errors => {
      const messages = [errors.text?.message, errors.organizationIds?.message].filter(Boolean);
      toast({ title: 'Check the fact', description: messages.join(' '), variant: 'destructive' });
    },
  );

  const sharedNow = isShared({ kind: scope, organizationIds, organizationName: selectedCustomers[0]?.label ?? null });

  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>{TITLES[mode]}</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <form
          id="memory-fact-form"
          onSubmit={event => {
            event.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-[var(--spacing-system-l)]"
        >
          <Controller
            name="text"
            control={form.control}
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
                <Textarea
                  {...field}
                  label={mode === 'add' ? 'Rule' : 'Fact'}
                  labelVariant="large"
                  rows={4}
                  disabled={pending}
                  invalid={!!fieldState.error}
                  error={fieldState.error?.message}
                  placeholder="Northwind's servers are patched only on Sundays, 02:00–05:00."
                />
                <p className="text-ods-text-secondary text-h6">
                  {mode === 'add'
                    ? 'Names, hostnames and conditions in full: Mingo loads the rule into every chat it belongs to and follows it when it acts.'
                    : 'Names, hostnames and conditions in full. The old wording stays in the history below.'}
                </p>
              </div>
            )}
          />

          <div className="flex flex-col gap-[var(--spacing-system-xs)]">
            <p className="text-ods-text-primary text-h3">Who recalls it</p>
            <Controller
              name="scope"
              control={form.control}
              render={({ field }) => (
                <RadioGroupBlock
                  name="memory-scope"
                  value={field.value}
                  onValueChange={value => {
                    const next = PICKABLE_SCOPES.find(option => option === value);
                    if (next) field.onChange(next);
                  }}
                  options={SCOPE_OPTIONS}
                  variant="grouped"
                  disabled={pending}
                  aria-label="Who recalls it"
                />
              )}
            />
            {scope === 'CUSTOMER' ? (
              <Controller
                name="organizationIds"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Autocomplete
                    multiple
                    label="Customers"
                    labelVariant="large"
                    options={customerOptions}
                    selectedOptions={selectedCustomers}
                    value={field.value}
                    onChange={field.onChange}
                    onInputChange={setCustomerSearch}
                    disableClientFilter
                    loading={customersLoading}
                    maxItems={MAX_CUSTOMERS}
                    placeholder="Pick one customer or several"
                    disabled={pending}
                    invalid={!!fieldState.error}
                    error={fieldState.error?.message}
                  />
                )}
              />
            ) : null}
            <p className="text-ods-text-secondary text-h6">
              What is said in one chat stays in that chat: Mingo uses it only there, and the chat keeps it as its
              record.
            </p>
          </div>

          {sharedNow ? (
            <p className="text-ods-text-secondary text-h6">
              This changes what every technician&apos;s Mingo knows about{' '}
              {sharedAudience({ kind: scope, organizationIds, organizationName: selectedCustomers[0]?.label ?? null })}.
              It is written down with your name, and the workspace is told.
            </p>
          ) : null}
        </form>

        {mode === 'edit' && entry ? <MemoryHistory entryId={entry.id} enabled={isOpen} /> : null}
      </ModalV2Content>
      <ModalV2Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" form="memory-fact-form" variant="accent" loading={pending} className="flex-1">
          {SUBMIT_LABELS[mode]}
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
