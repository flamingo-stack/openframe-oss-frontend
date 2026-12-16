'use client';
'use no memo';

import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Alert,
  Button,
  Field,
  Input,
  Textarea,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useRef } from 'react';
import { Controller, type UseFormReturn, useWatch } from 'react-hook-form';
import { MAX_PROFILE_BYTES, PROFILE_TOO_LARGE, type ProfileForm } from './profile-contract';
import { ProfileCustomersField } from './profile-customers-field';
import { registerProfileFileReader } from './profile-file-check';
import { ProfileIncidentFields } from './profile-incident-fields';
import { isWellFormedProfileXml } from './profile-settings';

/** The file the form holds cannot be read as XML: saving it would only get the API's refusal back. */
export function useInvalidProfileXml(form: UseFormReturn<ProfileForm>): boolean {
  const payload = useWatch({ control: form.control, name: 'payload' });
  return payload.trim().length > 0 && !isWellFormedProfileXml(payload);
}

/**
 * The profile form's fields, New and Edit alike. `locked`: the profile exists and the API cannot change its name or
 * its file (`UpdateMdmProfileInput` carries neither), so both are read-only.
 */
export function ProfileFormFields({
  form,
  locked,
  invalidXml,
  customersHelp,
}: {
  form: UseFormReturn<ProfileForm>;
  locked?: boolean;
  invalidXml: boolean;
  customersHelp: string;
}) {
  const {
    register,
    control,
    getValues,
    setError,
    setValue,
    clearErrors,
    formState: { errors },
  } = form;
  const uploadInput = useRef<HTMLInputElement>(null);
  // The lib's Button ignores the loading scope, and nothing may go into the form before what it starts from lands.
  const loading = useLoadingScope();

  useEffect(() => registerProfileFileReader(() => getValues('payload')), [getValues]);

  const upload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xml')) {
      setError('payload', { message: 'Select an .xml file.' });
      return;
    }
    if (file.size > MAX_PROFILE_BYTES) {
      setError('payload', { message: PROFILE_TOO_LARGE });
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const payload = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      clearErrors('payload');
      setValue('payload', payload, { shouldDirty: true, shouldValidate: true });
    } catch {
      setError('payload', { message: 'Could not read the XML file as UTF-8.' });
    }
  };

  return (
    <>
      <Field label="Name" error={errors.name?.message}>
        {field => <Input {...field} readOnly={locked} invalid={Boolean(errors.name)} {...register('name')} />}
      </Field>
      <Controller
        name="organizationIds"
        control={control}
        render={({ field }) => (
          <ProfileCustomersField
            value={field.value}
            onChange={field.onChange}
            error={errors.organizationIds?.message}
            help={customersHelp}
          />
        )}
      />
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <div className="flex items-center justify-between">
          <h2 className="text-h5">Profile file</h2>
          <Button
            type="button"
            variant="outline"
            size="small"
            disabled={locked || loading}
            onClick={() => uploadInput.current?.click()}
          >
            Upload .xml
          </Button>
          <input
            ref={uploadInput}
            hidden
            type="file"
            accept=".xml,text/xml,application/xml"
            onChange={event => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (file) void upload(file);
            }}
          />
        </div>
        <Field label="File content" error={errors.payload?.message}>
          {field => (
            <Textarea
              {...field}
              rows={4}
              className="font-mono"
              readOnly={locked}
              invalid={Boolean(errors.payload)}
              {...register('payload')}
            />
          )}
        </Field>
        {invalidXml && (
          <Alert variant="error" className="flex items-start gap-[var(--spacing-system-m)] p-[var(--spacing-system-m)]">
            <span className="shrink-0 pt-[var(--spacing-system-xxs)]">
              <AlertTriangleIcon size={20} />
            </span>
            <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
              <p className="text-h4">Can&apos;t add this profile</p>
              <p className="text-h6">The file must be valid XML.</p>
            </div>
          </Alert>
        )}
        <p className="text-ods-text-secondary text-h6">
          A Windows SyncML file with one or more Policy CSP settings. BitLocker settings aren&apos;t allowed here: use
          the built-in &ldquo;Disk encryption&rdquo; profile.
        </p>
      </section>
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-h5">When a device refuses it</h2>
        <Controller
          name="incidentRule"
          control={control}
          render={({ field }) => <ProfileIncidentFields rule={field.value} onChange={field.onChange} />}
        />
      </section>
      {errors.root?.message && (
        <p role="alert" className="text-ods-error">
          {errors.root.message}
        </p>
      )}
    </>
  );
}
