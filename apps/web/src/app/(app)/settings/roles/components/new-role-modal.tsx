'use client';
'use no memo';

import { Button, Input, Label, RadioGroupBlock, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import { z } from 'zod';
import type { newRoleModalMutation } from '@/__generated__/newRoleModalMutation.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { getRelayErrorCodes, getRelayErrorMessage } from '@/lib/handle-api-error';
import { createInput, firstSource, START_FROM_NOTHING } from '../utils/new-role';
import { copyName, descriptionProblem, NAME_TAKEN, nameProblem } from '../utils/role-fields';
import type { RoleRecord } from '../utils/role-record';
import { addRole } from '../utils/role-store';

const newRoleModalMutationNode = graphql`
  mutation newRoleModalMutation($input: CreateRoleInput!) {
    createRole(input: $input) {
      role {
        id
        ...roleRecord_role
      }
    }
  }
`;

interface NewRoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The role Duplicate copies; null for a new one. */
  copied: RoleRecord | null;
  roles: readonly RoleRecord[];
  /** The roles the person may give, by id. */
  grantable: ReadonlySet<string> | null;
  hiddenAreas: readonly string[];
  onCreated: (id: string) => void;
  /** The backend did not make it: what the page shows of the roles is out of date. */
  onRefused: () => void;
}

/** Makes a role from another one's levels, to be edited on the page. One form for each opening. */
export function NewRoleModal(props: NewRoleModalProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <NewRoleForm key={openingKey} {...props} /> : null;
}

/** The form's check, over the names taken now: the resolver is made anew on every render. */
function newRoleSchema(takenNames: readonly string[]) {
  const checked = (check: (value: string) => string | undefined) =>
    z.string().superRefine((value, ctx) => {
      const message = check(value);
      if (message) ctx.addIssue({ code: 'custom', message });
    });
  return z.object({
    name: checked(value => nameProblem(value, takenNames)),
    description: checked(descriptionProblem),
    /** A role's id, or `START_FROM_NOTHING`. */
    from: z.string(),
  });
}

function NewRoleForm({
  isOpen,
  onClose,
  copied,
  roles,
  grantable,
  hiddenAreas,
  onCreated,
  onRefused,
}: NewRoleModalProps) {
  const id = useId();
  const { toast } = useToast();
  const takenNames = roles.map(role => role.name);
  const sources = roles.filter(role => grantable?.has(role.id));
  const [commit, isInFlight] = useMutation<newRoleModalMutation>(newRoleModalMutationNode);
  const form = useForm<z.infer<ReturnType<typeof newRoleSchema>>>({
    resolver: zodResolver(newRoleSchema(takenNames)),
    defaultValues: {
      name: copied ? copyName(copied.name, takenNames) : '',
      description: copied?.description ?? '',
      from: firstSource(sources, copied),
    },
  });
  const { errors } = form.formState;
  const [name, from] = form.watch(['name', 'from']);
  const source = sources.find(role => role.id === from) ?? null;

  const submit = form.handleSubmit(values => {
    commit({
      variables: { input: createInput(values, source, hiddenAreas) },
      updater: store => {
        const role = store.getRootField('createRole')?.getLinkedRecord('role');
        if (role) addRole(store, role);
      },
      onCompleted: ({ createRole }) => {
        toast({
          title: `${values.name.trim()} created`,
          description: 'Nobody has it yet: adjust its levels, then give it on the Employees page.',
          variant: 'success',
        });
        onClose();
        onCreated(createRole.role.id);
      },
      onError: error => {
        if (getRelayErrorCodes(error).includes('ROLE_NAME_TAKEN')) form.setError('name', { message: NAME_TAKEN });
        toast({
          title: 'Role not created',
          description: getRelayErrorMessage(error, 'Failed to create the role'),
          variant: 'destructive',
        });
        onRefused();
      },
    });
  });

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      title="New role"
      className="max-w-2xl"
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isInFlight}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={() => void submit()}
            disabled={!name.trim() || isInFlight}
            loading={isInFlight}
          >
            Create and edit levels
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <Label variant="large" htmlFor={`${id}-name`}>
          Name *
        </Label>
        <Input
          id={`${id}-name`}
          placeholder="Backup operator"
          className="bg-ods-card"
          autoFocus
          disabled={isInFlight}
          error={errors.name?.message}
          {...form.register('name')}
        />
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <Label variant="large" htmlFor={`${id}-description`}>
          Description
        </Label>
        <Textarea
          id={`${id}-description`}
          placeholder="Who holds it and what they do"
          rows={2}
          className="bg-ods-card"
          disabled={isInFlight}
          error={errors.description?.message}
          {...form.register('description')}
        />
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <Label variant="large" id={`${id}-from`}>
          Start from
        </Label>
        <Controller
          name="from"
          control={form.control}
          render={({ field }) => (
            <RadioGroupBlock
              name={`${id}-source`}
              variant="grouped"
              aria-labelledby={`${id}-from`}
              value={field.value}
              onValueChange={field.onChange}
              disabled={isInFlight}
              options={[
                ...sources.map(role => ({
                  value: role.id,
                  label: role.name,
                  description: role.description || undefined,
                })),
                { value: START_FROM_NOTHING, label: 'Nothing', description: 'Every area starts at None' },
              ]}
            />
          )}
        />
        {source && (
          <p className="text-ods-text-secondary text-h6">
            Levels are copied from {source.name} and edited on the Roles page. Nothing is shared afterwards: changing{' '}
            {source.name} later does not change this role.
          </p>
        )}
      </div>
    </SimpleModal>
  );
}
