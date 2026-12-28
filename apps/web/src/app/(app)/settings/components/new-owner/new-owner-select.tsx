'use client';

import type { AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { NewOwnerCandidates } from './new-owner-candidates';
import { NewOwnerField } from './new-owner-field';

const NO_OPTIONS: AutocompleteOption[] = [];

interface NewOwnerSelectProps {
  currentUserId: string;
  organizationName: string;
  /** The picked user's node id. */
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
  /** What stands in for the picker where there is nobody to pick; left out, the account deletion's text. */
  onlyMemberText?: ReactNode;
}

/**
 * "New Owner" picker, for the owner variant of the delete-account modal and for
 * transferring the ownership alone. It mounts with the modal, so the users
 * request fires only while the owner has it open.
 */
export function NewOwnerSelect({
  currentUserId,
  organizationName,
  value,
  onChange,
  disabled,
  onlyMemberText,
}: NewOwnerSelectProps) {
  const [input, setInput] = useState('');
  const debouncedInput = useDebounce(input, 300);
  const search = useDeferredValue(debouncedInput);
  const [picked, setPicked] = useState<AutocompleteOption | null>(null);

  return (
    <ContentErrorBoundary
      fallback={() => (
        <NewOwnerField
          options={NO_OPTIONS}
          value={null}
          onChange={() => {}}
          onSearch={() => {}}
          disabled
          error="Couldn't load the members. Close and reopen to try again."
        />
      )}
    >
      <NewOwnerCandidates
        currentUserId={currentUserId}
        organizationName={organizationName}
        search={search}
        isSearching={search !== input}
        onSearch={setInput}
        value={value}
        picked={picked}
        onChange={option => {
          setPicked(option);
          onChange(option?.value ?? '');
        }}
        disabled={disabled}
        onlyMemberText={onlyMemberText}
      />
    </ContentErrorBoundary>
  );
}
