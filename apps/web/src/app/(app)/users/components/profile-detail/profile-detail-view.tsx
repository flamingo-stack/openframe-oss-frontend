'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileDetailViewQuery as ProfileDetailViewQueryType } from '@/__generated__/profileDetailViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { routes } from '@/lib/routes';
import { USER_DETAIL_TITLE } from '../user-detail/user-detail-header';
import { UserDetailView } from '../user-detail/user-detail-view';
import { LoadFailed, USER_LOAD_ERROR } from './load-failed';
import { ProfilePage } from './profile-page';

/**
 * The user page with `client-identity` on (CONTRACT.md 0.12 §2 and §7): a person, read by `profile(id)`, whatever
 * directories they are in. The title and the tabs wait for it together: an id that names no profile is a directory
 * account's (a device's, a group's or a Left out row's link), and opens Tenant Management's page as it does today.
 */
const profileDetailViewQuery = graphql`
  query profileDetailViewQuery($id: ID!) {
    profile(id: $id) {
      id
      ...profilePage_profile
    }
  }
`;

/** The whole page could not be read (Figma IAM, 11.6): the way back to Users stays, no tab does. */
const userLoadFailed = (retry: () => void, { isOffline }: { isOffline: boolean }): ReactNode => (
  <PageLoadFailure title={USER_DETAIL_TITLE} listHref={routes.users.list}>
    {/* The frame takes the padding off its own child, which is the block's if it is that child. */}
    <div>
      <LoadFailed title={USER_LOAD_ERROR} retry={retry} isOffline={isOffline} />
    </div>
  </PageLoadFailure>
);

export function ProfileDetailView({ id }: { id: string }) {
  return (
    <ContentErrorBoundary label="UserPage" fallback={userLoadFailed}>
      <ProfileLoader id={id} />
    </ContentErrorBoundary>
  );
}

function ProfileLoader({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading user">
      <ProfileReader id={id} />
    </LoadingSuspense>
  );
}

function ProfileReader({ id }: { id: string }) {
  if (useLoadingScope()) return <ProfilePage profile={null} />;
  return <ProfileQuery id={id} />;
}

function ProfileQuery({ id }: { id: string }) {
  const retryKey = useRetryKey();
  const { profile } = useLazyLoadQuery<ProfileDetailViewQueryType>(
    profileDetailViewQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // A folded id (a profile a join folded into another) reads as the kept profile under its own id (CONTRACT.md 0.12
  // §1): the address follows it, so the page and every action on it name the profile that stayed.
  const keptId = profile && profile.id !== id ? profile.id : null;
  const router = useRouter();
  useEffect(() => {
    if (keptId) router.replace(routes.users.details(keptId));
  }, [keptId, router]);
  // Not a profile: a directory account's id, or nobody (Tenant Management's page then says "User not found").
  // TODO(BE, not asked yet): a way from a directory account to its person (`DirectoryAccount.profile`), so these links
  // open the person.
  if (!profile) return <UserDetailView id={id} />;
  return <ProfilePage profile={profile} />;
}
