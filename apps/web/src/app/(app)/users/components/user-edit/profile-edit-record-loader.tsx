'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useLayoutEffect, useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileEditRecordLoaderQuery as ProfileEditRecordLoaderQueryType } from '@/__generated__/profileEditRecordLoaderQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { type ProfileEditRecord, readProfileEditRecord } from './profile-edit-form';

const profileEditRecordLoaderQuery = graphql`
  query profileEditRecordLoaderQuery($id: ID!) {
    profile(id: $id) {
      ...profileEditForm_profile
    }
  }
`;

/** `account`: the id names no profile, so it is a directory account's, and its page is today's Edit User. */
export type ProfileEditRecordState =
  { status: 'loading' } | { status: 'account' } | { status: 'ready'; record: ProfileEditRecord };

interface ProfileEditRecordLoaderProps {
  id: string;
  onResolved: (state: ProfileEditRecordState) => void;
}

/**
 * The page's data island, with its own boundary: it draws nothing and hands the record up, where the owner of `useForm`
 * seeds the form (`useSeedForm`: the write cannot happen here).
 */
export function ProfileEditRecordLoader(props: ProfileEditRecordLoaderProps) {
  return (
    <LoadingSuspense label="Loading profile" className="contents">
      <ProfileEditRecordReader {...props} />
    </LoadingSuspense>
  );
}

function ProfileEditRecordReader(props: ProfileEditRecordLoaderProps) {
  // In a loading scope (its boundary's fallback, or the module's flag window) nothing is read or handed up.
  if (useLoadingScope()) return null;
  return <ProfileEditRecordQuery {...props} />;
}

function ProfileEditRecordQuery({ id, onResolved }: ProfileEditRecordLoaderProps) {
  const retryKey = useRetryKey();
  const { profile } = useLazyLoadQuery<ProfileEditRecordLoaderQueryType>(
    profileEditRecordLoaderQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );

  // Identity matters: `useSeedForm` seeds once per record object, so a new one is built only for a new answer.
  const state = useMemo<ProfileEditRecordState>(
    () => (profile ? { status: 'ready', record: readProfileEditRecord(profile) } : { status: 'account' }),
    [profile],
  );

  // Layout effect: the page seeds and unlocks the fields before the paint when the record is cached.
  useLayoutEffect(() => {
    onResolved(state);
  }, [state, onResolved]);

  return null;
}
