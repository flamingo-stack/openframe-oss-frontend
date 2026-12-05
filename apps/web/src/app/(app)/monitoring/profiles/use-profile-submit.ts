'use client';

import { type FormEvent, useRef } from 'react';
import type { FieldValues, UseFormHandleSubmit } from 'react-hook-form';
import { useGuardedSubmit } from '@/lib/form-save';

export function useProfileSubmit<T extends FieldValues>(
  handleSubmit: UseFormHandleSubmit<T>,
  persist: (values: T) => Promise<void>,
) {
  const submit = useGuardedSubmit();
  const writeInProgress = useRef(false);

  async function save(values: T) {
    writeInProgress.current = true;
    try {
      await persist(values);
    } finally {
      writeInProgress.current = false;
    }
  }

  return (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (writeInProgress.current) return;
    submit<T>(
      'Could not save the profile',
      (pass, fail) => void handleSubmit(pass, fail)(),
      values => void save(values),
    );
  };
}
