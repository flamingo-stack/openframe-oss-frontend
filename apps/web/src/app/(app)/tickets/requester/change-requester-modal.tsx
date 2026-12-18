'use client';

import { Button, ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import type { PersonOption } from './requester-form';
import { RequesterPicker } from './requester-picker';
import { isRequesterRefusal } from './requester-presentation';
import { RequesterRefusedError, useChangeTicketRequester } from './use-ticket-requester';

interface ChangeRequesterModalProps {
  ticketId: string;
  /** The ticket's customer: the picker offers its people (A7). */
  organizationId: string | null;
  /** The requester now, as the picker shows it; null when the ticket has none. */
  current: PersonOption | null;
  onClose: () => void;
}

/**
 * Change requester (prototype tab 8): pick another person of the ticket's customer, or remove the requester. Neither
 * changes the ticket's customer (A11). Mounted only while open, so each opening starts from the requester now.
 */
export function ChangeRequesterModal({ ticketId, organizationId, current, onClose }: ChangeRequesterModalProps) {
  const [picked, setPicked] = useState<PersonOption | null>(current);
  const change = useChangeTicketRequester(ticketId, { onDone: onClose });
  const refusal =
    change.error instanceof RequesterRefusedError && isRequesterRefusal(change.error)
      ? change.error.message
      : undefined;
  // The same person sent back counts as not sent (A9): Save waits for another one.
  const unchanged = !picked || picked.value === current?.value;

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      className="max-w-xl"
      header={
        <>
          <ModalV2Title>{current ? 'Change Requester' : 'Set Requester'}</ModalV2Title>
          <p className="mt-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
            The person who raised this ticket. The ticket keeps its customer.
          </p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-lf)]"
      footer={
        <>
          {current && (
            <Button
              type="button"
              variant="outline"
              onClick={() => change.mutate(null)}
              disabled={change.isPending}
              className="mr-auto"
            >
              Remove Requester
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={change.isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => picked && change.mutate(picked.value)}
            disabled={unchanged || change.isPending}
            loading={change.isPending}
          >
            Save
          </Button>
        </>
      }
    >
      <RequesterPicker
        organizationId={organizationId}
        value={picked}
        onChange={person => {
          change.reset();
          setPicked(person);
        }}
        disabled={change.isPending}
        error={refusal}
      />
    </SimpleModal>
  );
}
