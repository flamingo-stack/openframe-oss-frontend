'use client';

import { useEffect, useState } from 'react';
import { isSaasTenantMode } from '@/lib/app-mode';
import { CreateProfile } from '../profile-create';
import { useProfilePrefillStore } from '../profile-mingo-draft';

export default function NewMdmProfilePage() {
  return isSaasTenantMode() ? <NewProfileWithDraft /> : null;
}

function NewProfileWithDraft() {
  const nextDraft = useProfilePrefillStore(state => state.draft);
  const setDraft = useProfilePrefillStore(state => state.setDraft);
  const [draft, setFormDraft] = useState(nextDraft);
  if (nextDraft && nextDraft !== draft) setFormDraft(nextDraft);
  useEffect(() => {
    if (nextDraft === draft && draft) setDraft(undefined);
  }, [draft, nextDraft, setDraft]);
  return <CreateProfile key={draft?.toolCallId} draft={draft?.values} />;
}
