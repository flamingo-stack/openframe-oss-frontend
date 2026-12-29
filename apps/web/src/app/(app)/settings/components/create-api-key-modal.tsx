'use client';

import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { CreateApiKeyForm, type CreateApiKeyFormProps } from './create-api-key-form';

/** One form for each opening. */
export function CreateApiKeyModal(props: CreateApiKeyFormProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <CreateApiKeyForm key={openingKey} {...props} /> : null;
}
