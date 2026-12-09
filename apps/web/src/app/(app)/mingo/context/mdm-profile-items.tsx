'use client';

import { ContextItemsList } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useMemo } from 'react';
import { useProfiles } from '@/app/(app)/monitoring/profiles/use-profiles';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { SectionLoadError } from '@/app/components/shared';
import { MDM_PROFILE_CONTEXT_KIND } from './context-types';
import { type ContextItemsProps, useClientPaging } from './items-shared';

export function MdmProfileItems(props: ContextItemsProps) {
  const enabled = useWindowsMdmProfilesGate() === 'on';
  return enabled ? <MdmProfileItemsList {...props} /> : null;
}

function MdmProfileItemsList({ query, selectedKeys, onToggle, atLimit }: ContextItemsProps) {
  const profiles = useProfiles();
  const matches = useMemo(() => {
    const filter = query.trim().toLowerCase();
    return (profiles.data ?? [])
      .filter(profile => profile.name.toLowerCase().includes(filter))
      .map(profile => ({ type: MDM_PROFILE_CONTEXT_KIND, id: profile.id, label: profile.name }));
  }, [profiles.data, query]);
  const { items, hasMore, loadMore } = useClientPaging(matches);

  if (profiles.isError)
    return <SectionLoadError message="Couldn't load configuration profiles." onRetry={() => void profiles.refetch()} />;
  if (profiles.isPending) return <p role="status">Loading configuration profiles…</p>;
  return (
    <ContextItemsList
      items={items}
      selectedKeys={selectedKeys}
      onToggle={onToggle}
      atLimit={atLimit}
      hasMore={hasMore}
      onLoadMore={loadMore}
      emptyLabel="No configuration profiles"
    />
  );
}
