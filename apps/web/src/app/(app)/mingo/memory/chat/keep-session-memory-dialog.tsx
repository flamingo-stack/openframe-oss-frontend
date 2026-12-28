'use client';
'use no memo';

import {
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
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { toGlobalId } from '@/lib/relay-id';
import { memoryQueryKeys } from '../api/memory-api';
import {
  type ChatMemoryContext,
  keepSessionMemoryEntry,
  memoryChatQueryKeys,
  type SessionMemoryEntry,
} from '../api/memory-chat-api';
import { MemoryCustomersPicker } from '../components/memory-customers-picker';
import { PICKABLE_SCOPES, scopeLabel } from '../utils/memory-presentation';
import { memoryRequestId } from '../utils/memory-request-id';

const keepSchema = z
  .object({
    kind: z.enum(['NOTE', 'RULE']),
    scope: z.enum(PICKABLE_SCOPES),
    organizationIds: z.array(z.string()),
  })
  .refine(value => value.scope !== 'CUSTOMER' || value.organizationIds.length > 0, {
    path: ['organizationIds'],
    message: 'Pick at least one customer.',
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
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const form = useForm<z.infer<typeof keepSchema>>({
    resolver: zodResolver(keepSchema),
    defaultValues: { kind: entry.kind, scope: 'PERSONAL', organizationIds: [] },
  });
  const customerScope = form.watch('scope') === 'CUSTOMER';
  const keep = useMutation({
    mutationFn: async ({ kind, scope, organizationIds }: z.infer<typeof keepSchema>) => {
      const customers = scope === 'CUSTOMER' ? [...organizationIds].sort() : [];
      return keepSessionMemoryEntry({
        dialogId,
        entryId: entry.id,
        expectedRevisionId: entry.currentRevision.id,
        requestId: await memoryRequestId([entry.currentRevision.id, kind, scope, ...customers]),
        kind,
        scope: { kind: scope, organizationIds: customers.map(id => toGlobalId('Organization', id)) },
      });
    },
    onSuccess: kept => {
      // The row turns into "Saved to Memory" at once; the refetch below then confirms it from the backend.
      queryClient.setQueryData<ChatMemoryContext | null>(memoryChatQueryKeys.context(dialogId), context =>
        context
          ? {
              ...context,
              sessionEntries: context.sessionEntries.map(session =>
                session.id === entry.id ? { ...session, savedCopy: kept } : session,
              ),
            }
          : context,
      );
      void queryClient.invalidateQueries({ queryKey: memoryQueryKeys.all });
      toast({ title: 'Saved to Memory', variant: 'success' });
      onClose();
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: memoryQueryKeys.all });
      toast({ title: "Couldn't keep this entry", description: error.message, variant: 'destructive' });
    },
  });
  const submit = form.handleSubmit(
    values => {
      if (!keep.isPending) keep.mutate(values);
    },
    errors => {
      if (errors.organizationIds?.message) {
        toast({
          title: "Couldn't keep this entry",
          description: errors.organizationIds.message,
          variant: 'destructive',
        });
      }
    },
  );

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
              name="organizationIds"
              control={form.control}
              render={({ field, fieldState }) => (
                <MemoryCustomersPicker
                  value={field.value}
                  onChange={field.onChange}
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
        <Button type="button" variant="outline" onClick={onClose} disabled={keep.isPending} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" form={formId} loading={keep.isPending} className="flex-1">
          Keep
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
