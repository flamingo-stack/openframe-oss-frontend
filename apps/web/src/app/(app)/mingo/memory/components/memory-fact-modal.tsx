'use client';
'use no memo';

import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Alert,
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
import { type Control, Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { rawIdOfType } from '@/lib/relay-id';
import type { MemoryEntry } from '../api/memory-api';
import { MemoryWriteError } from '../api/memory-write-error';
import { useMemoryMutations } from '../hooks/use-memory-mutations';
import {
  isShared,
  PICKABLE_SCOPES,
  type PickableScope,
  SCOPE_AUDIENCE,
  scopeLabel,
  sharedAudience,
} from '../utils/memory-presentation';
import { MAX_MEMORY_CUSTOMERS } from './memory-customers-picker';
import { MemoryHistory } from './memory-history';

const factSchema = z
  .object({
    text: z.string().trim().min(1, 'Write the fact.'),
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
  return { text, scope, organizationIds: entry.scope.organizations.map(({ id }) => rawIdOfType('Organization', id)) };
}

function storedCustomerOptions(
  entry: MemoryEntry | undefined,
  organization: MemoryFactModalProps['defaultOrganization'],
) {
  return [
    ...(organization?.name ? [{ value: rawIdOfType('Organization', organization.id), label: organization.name }] : []),
    ...(entry?.scope.organizations.map(customer => ({
      value: rawIdOfType('Organization', customer.id),
      label: customer.name,
    })) ?? []),
  ];
}

function selectedCustomerOptions(
  ids: string[],
  options: ReturnType<typeof useOrganizationOptions>['options'],
  known: ReturnType<typeof storedCustomerOptions>,
) {
  return ids.map(
    id =>
      options.find(option => option.value === id) ??
      known.find(option => option.value === id) ?? { value: id, label: 'Customer' },
  );
}

/** The wording: what Mingo reads. Typing clears what the server refused on the last save. */
function FactTextField({
  control,
  mode,
  disabled,
  onEdit,
}: {
  control: Control<FactValues>;
  mode: MemoryFactModalMode;
  disabled: boolean;
  onEdit: () => void;
}) {
  return (
    <Controller
      name="text"
      control={control}
      render={({ field, fieldState }) => (
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <Textarea
            {...field}
            onChange={event => {
              onEdit();
              field.onChange(event);
            }}
            label={mode === 'add' ? 'Rule' : 'Fact'}
            labelVariant="large"
            rows={4}
            disabled={disabled}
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
  );
}

/**
 * What the server refused on the last save, inside the dialog: a toast is gone before the text is shortened. The
 * lengths are the server's to decide (a Rule's token cost depends on how it is rendered), so the form does not guess.
 */
function SaveRefusal({ message }: { message: string }) {
  return (
    <Alert
      // A tall dialog scrolls: bring the refusal into view the moment it appears.
      ref={node => node?.scrollIntoView({ block: 'nearest' })}
      variant="error"
      role="alert"
      className="flex items-start gap-[var(--spacing-system-xs)] p-[var(--spacing-system-s)]"
    >
      <span className="shrink-0">
        <AlertTriangleIcon size={20} />
      </span>
      <p className="break-words text-h6">{message}</p>
    </Alert>
  );
}

/**
 * Add Rule, Edit and Make It a Rule (brief 5.2): the wording, who recalls it (Personal · Customers · Workspace, with the
 * customers it names), and on an existing fact its history. A person adds rules only: notes are Mingo's. Saving a shared
 * fact says whose Mingo it changes. The page is the deliberate act, so there is no approval step.
 */
export function MemoryFactModal(props: MemoryFactModalProps) {
  const { mode, entry, defaultOrganization, isOpen, onClose } = props;
  const { toast } = useToast();
  const { create, update, promote } = useMemoryMutations();
  const [requestId] = useState(() => crypto.randomUUID());
  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedSearch = useDebounce(customerSearch, 300);
  const { options: customerOptions, isLoading: customersLoading } = useOrganizationOptions(debouncedSearch, isOpen);

  // A refusal naming no field (a Rule over the token budget): shown beside the action until the text changes.
  const [refusal, setRefusal] = useState<string | null>(null);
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
  );

  const pending = create.isPending || update.isPending || promote.isPending;

  const submit = form.handleSubmit(
    values => {
      const content = {
        text: values.text.trim(),
        targets: entry ? entry.targets : [],
        scope: { kind: values.scope, organizationIds: values.scope === 'CUSTOMER' ? values.organizationIds : [] },
      };
      setRefusal(null);
      const done = {
        onSuccess: onClose,
        onError: (error: unknown) => {
          if (!(error instanceof MemoryWriteError) || error.isConflict) return;
          if (error.fields.includes('text')) form.setError('text', { type: 'server', message: error.message });
          else setRefusal(error.message);
        },
      };
      if (mode === 'add') create.mutate({ content, requestId }, done);
      else if (entry && mode === 'promote') promote.mutate({ entry, content }, done);
      else if (entry) update.mutate({ entry, content }, done);
    },
    errors => {
      const messages = [errors.text?.message, errors.organizationIds?.message].filter(Boolean);
      toast({ title: 'Check the fact', description: messages.join(' '), variant: 'destructive' });
    },
  );

  const selectedScope = {
    kind: scope,
    organizations: selectedCustomers.map(customer => ({ id: customer.value, name: customer.label })),
  };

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
          <FactTextField control={form.control} mode={mode} disabled={pending} onEdit={() => setRefusal(null)} />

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
                    closeOnSelect
                    label="Customers"
                    labelVariant="large"
                    options={customerOptions}
                    selectedOptions={selectedCustomers}
                    value={field.value}
                    onChange={field.onChange}
                    onInputChange={setCustomerSearch}
                    disableClientFilter
                    loading={customersLoading}
                    maxItems={MAX_MEMORY_CUSTOMERS}
                    placeholder="Pick one customer or several"
                    disabled={pending}
                    invalid={!!fieldState.error}
                    error={fieldState.error?.message}
                  />
                )}
              />
            ) : null}
            <p className="text-ods-text-secondary text-h6">
              {/* Why "This chat" is not offered here: a fact for one chat is said in that chat. */}
              To keep something for one chat only, tell Mingo in that chat.
            </p>
          </div>

          {isShared(selectedScope) ? (
            <p className="text-ods-text-secondary text-h6">
              This changes what every technician&apos;s Mingo knows about {sharedAudience(selectedScope)}. It is written
              down with your name, and the workspace is told.
            </p>
          ) : null}
          {refusal ? <SaveRefusal message={refusal} /> : null}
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
