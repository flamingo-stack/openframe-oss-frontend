'use client';

import { useState } from 'react';
import { CreateApiKeyForm, type CreateApiKeyFormProps } from './create-api-key-form';

/** One form for each opening: closing keeps the old one on screen through the animation, opening starts an empty one. */
export function CreateApiKeyModal(props: CreateApiKeyFormProps) {
  const [opening, setOpening] = useState({ count: 0, isOpen: false });
  if (opening.isOpen !== props.isOpen) {
    setOpening({ count: opening.count + (props.isOpen ? 1 : 0), isOpen: props.isOpen });
  }
  if (opening.count === 0) return null;
  return <CreateApiKeyForm key={opening.count} {...props} />;
}
