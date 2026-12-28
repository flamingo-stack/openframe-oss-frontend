'use client';
'use no memo';

import { PlusCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { type UseFormReturn, useFieldArray } from 'react-hook-form';
import type { InviteValues } from './invite-form';

/** The people to invite, an email a row. One that was refused stays, with the reason under it. */
export function InviteEmailsField({ form, disabled }: { form: UseFormReturn<InviteValues>; disabled: boolean }) {
  const labelId = useId();
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'rows' });
  const { errors } = form.formState;

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Label variant="large" id={labelId}>
        User Email
      </Label>
      {fields.map((row, index) => {
        const error = errors.rows?.[index]?.email?.message;
        const errorId = `${labelId}-error-${row.id}`;
        return (
          <div key={row.id} className="flex items-start gap-[var(--spacing-system-xsf)]">
            <div className="min-w-0 flex-1">
              <Input
                type="email"
                aria-label={`Email ${index + 1}`}
                placeholder="Enter Email Here"
                disabled={disabled}
                invalid={Boolean(error)}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                {...form.register(`rows.${index}.email`)}
              />
              {/* In the flow and whole, not the input's own one-line message over the row below: a reason of the
                  server's can be long. */}
              {error && (
                <p id={errorId} role="alert" className="text-ods-error text-h6 [overflow-wrap:anywhere]">
                  {error}
                </p>
              )}
            </div>
            {fields.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove email ${index + 1}`}
                leftIcon={<TrashIcon />}
                className="shrink-0 [&_svg]:!text-ods-error"
                onClick={() => remove(index)}
                disabled={disabled}
              />
            )}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="small"
        className="self-start"
        onClick={() => append({ email: '' })}
        leftIcon={<PlusCircleIcon size={24} />}
        disabled={disabled}
      >
        Add More Users
      </Button>
    </div>
  );
}
