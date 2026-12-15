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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { memoryQueryKeys } from '../api/memory-api';
import { keepSessionMemoryEntry, type SessionMemoryEntry } from '../api/memory-chat-api';
import { PICKABLE_SCOPES, scopeLabel } from '../utils/memory-presentation';

const keepSchema = z
  .object({
    kind: z.enum(['NOTE', 'RULE']),
    scope: z.enum(PICKABLE_SCOPES),
    customerId: z.string().nullable(),
  })
  .refine(value => value.scope !== 'CUSTOMER' || Boolean(value.customerId), {
    path: ['customerId'],
    message: 'Pick a customer.',
  });

export function KeepSessionMemoryDialog({
  dialogId,
  entry,
  onClose,
}: {
  dialogId: string;
  entry: SessionMemoryEntry;
  onClose: () => void;
}) {
  const formId = useId();
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const form = useForm<z.infer<typeof keepSchema>>({
    resolver: zodResolver(keepSchema),
    defaultValues: { kind: entry.kind, scope: 'PERSONAL', customerId: null },
  });
  const customerScope = form.watch('scope') === 'CUSTOMER';
  const debouncedSearch = useDebounce(search, 300);
  const { options, isLoading } = useOrganizationOptions(debouncedSearch, customerScope);
  const keep = useMutation({
    mutationFn: ({ kind, scope, customerId }: z.infer<typeof keepSchema>) =>
      keepSessionMemoryEntry({
        dialogId,
        entryId: entry.id,
        expectedRevisionId: entry.currentRevision.id,
        requestId: [entry.currentRevision.id, kind, scope, scope === 'CUSTOMER' ? customerId : null].join(':'),
        kind,
        scope: { kind: scope, organizationIds: customerId ? [customerId] : [] },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: memoryQueryKeys.all });
      toast({ title: 'Saved to Memory', variant: 'success' });
      onClose();
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: memoryQueryKeys.all });
      toast({ title: "Couldn't keep this entry", description: error.message, variant: 'destructive' });
    },
  });
  const submit = form.handleSubmit(values => {
    if (!keep.isPending) keep.mutate(values);
  });

  return (
    <ModalV2 isOpen onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>Keep in Memory</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <form
          id={formId}
          onSubmit={event => void submit(event)}
          className="flex flex-col gap-[var(--spacing-system-m)]"
        >
          <p className="break-words text-h4">{entry.text}</p>
          <Controller
            name="kind"
            control={form.control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={keep.isPending}>
                <SelectTrigger label="Kind" labelVariant="large">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NOTE">Note</SelectItem>
                  <SelectItem value="RULE">Rule</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          <Controller
            name="scope"
            control={form.control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={keep.isPending}>
                <SelectTrigger label="Who recalls it" labelVariant="large">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PICKABLE_SCOPES.map(scope => (
                    <SelectItem key={scope} value={scope}>
                      {scopeLabel(scope)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {customerScope && (
            <Controller
              name="customerId"
              control={form.control}
              render={({ field, fieldState }) => (
                <Autocomplete
                  label="Customer"
                  labelVariant="large"
                  options={options}
                  value={field.value}
                  onChange={field.onChange}
                  onInputChange={setSearch}
                  disableClientFilter
                  loading={isLoading}
                  disabled={keep.isPending}
                  invalid={fieldState.invalid}
                  error={fieldState.error?.message}
                />
              )}
            />
          )}
        </form>
      </ModalV2Content>
      <ModalV2Footer>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" form={formId} disabled={keep.isPending}>
          {keep.isPending ? 'Saving…' : 'Keep'}
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
