'use client';
'use no memo';

import { useWatch } from 'react-hook-form';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { PrimaryUserMismatch } from './primary-user-mismatch';
import type { RequesterPick, TicketForm } from './requester-field';

interface RequesterMismatchProps {
  form: TicketForm;
  requester: RequesterPick;
}

/** New ticket, under Device (Figma 8.2): the picked requester is not the picked device's primary user. */
export function RequesterMismatch({ form, requester }: RequesterMismatchProps) {
  const gate = useClientIdentityGate();
  const deviceId = useWatch({ control: form.control, name: 'deviceId' });
  if (gate !== 'on' || !deviceId || !requester.choice) return null;
  return <PrimaryUserMismatch deviceId={deviceId} requester={requester.choice} />;
}
