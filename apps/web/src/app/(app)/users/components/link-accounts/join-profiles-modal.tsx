'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { ModalV2Content, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { joinProfilesModal_profile$key } from '@/__generated__/joinProfilesModal_profile.graphql';
import type {
  joinProfilesModalQuery as JoinPreviewQueryType,
  joinProfilesModalQuery$data,
} from '@/__generated__/joinProfilesModalQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { getRelayErrorCodes } from '@/lib/handle-api-error';
import { JoinFooter } from './join-footer';
import { JOIN_FORM_CLASSES, JoinForm, type JoinPair, type JoinPicks } from './join-form';
import { JOIN_PROFILES_TITLE, type JoinProfile } from './join-texts';
import { useJoinProfiles, usePairGone } from './use-join-profiles';

/**
 * The pair as a join would find it (CONTRACT.md 0.12 §1 `joinPreview`), asked one way round: which of the two stays
 * changes neither the suggestion nor the block, and the counts of what moves are not shown.
 */
const joinProfilesModalQuery = graphql`
  query joinProfilesModalQuery($firstId: ID!, $secondId: ID!) {
    joinPreview(keepId: $firstId, foldId: $secondId) {
      keep {
        ...joinProfilesModal_profile
      }
      fold {
        ...joinProfilesModal_profile
      }
      suggestedKeepId
      blockedBy
    }
  }
`;

const profileFragment = graphql`
  fragment joinProfilesModal_profile on Profile @inline {
    id
    displayName
    jobTitle
    email
    createdBy
    createdAt
    notAPerson
    editableFields
    linkedAccounts {
      system
      state
    }
    customers {
      organizationId
      name
    }
  }
`;

const readProfile = (ref: joinProfilesModal_profile$key): JoinProfile =>
  readInlineData<joinProfilesModal_profile$key>(profileFragment, ref);

function toJoinPair({ joinPreview }: joinProfilesModalQuery$data): JoinPair {
  return {
    first: readProfile(joinPreview.keep),
    second: readProfile(joinPreview.fold),
    suggestedKeepId: joinPreview.suggestedKeepId,
    blockedBy: joinPreview.blockedBy,
  };
}

/** A refusal of the read that Retry cannot help: the two are one profile now, or one of them is gone. */
const PAIR_GONE_CODES = ['BAD_REQUEST', 'NOT_FOUND', 'PROFILE_NOT_FOUND'];

interface JoinFormReadProps {
  firstId: string;
  secondId: string;
  picks: JoinPicks;
  onPick: (picks: Partial<JoinPicks>) => void;
  /** Bumped when a refusal says the preview is out of date. */
  refreshKey: number;
  isJoining: boolean;
  onJoin: ReturnType<typeof useJoinProfiles>['join'];
  onCancel: () => void;
}

function JoinFormQuery({ firstId, secondId, refreshKey, ...form }: JoinFormReadProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<JoinPreviewQueryType>(
    joinProfilesModalQuery,
    { firstId, secondId },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${refreshKey}` },
  );
  return <JoinForm {...form} pair={toJoinPair(data)} />;
}

/**
 * In a loading scope the form draws its loading form, Cancel live; out of it, the read. The loading form is a pair with
 * a directory account (2.3): every possible duplicate is one, and only two contacts have more to draw.
 */
function JoinFormReader(props: JoinFormReadProps) {
  if (!useLoadingScope()) return <JoinFormQuery {...props} />;
  return (
    <>
      <ModalV2Content className={JOIN_FORM_CLASSES}>
        <TextLineSkeleton type="h4" lines={2} />
        <TextLineSkeleton type="h6" className="w-3/4" />
      </ModalV2Content>
      <TextLineSkeleton type="h6" className="w-1/4" />
      <JoinFooter onCancel={props.onCancel} />
    </>
  );
}

function JoinFormLoader(props: JoinFormReadProps) {
  return (
    <LoadingSuspense live label="Loading the two profiles">
      <JoinFormReader {...props} />
    </LoadingSuspense>
  );
}

interface JoinProfilesModalProps {
  /** The pair, in the order the options are drawn. */
  firstId: string;
  secondId: string;
  onClose: () => void;
  /** The join landed: the profile that stays. The modal closes first. */
  onJoined: (keptId: string) => void;
}

/**
 * Join Profiles (Figma "IAM 20261225" 2.3, 2.5, 2.9, 4.2, 4.6, 10.5): what the two profiles become, then one click. Two
 * contacts also leave a choice of the profile, the name and the title that stay. Opened from a possible duplicate and
 * from Link Accounts, mounted only while open. A clean preview is not a promise: `joinProfiles` checks again.
 */
export function JoinProfilesModal({ firstId, secondId, onClose, onJoined }: JoinProfilesModalProps) {
  const [picks, setPicks] = useState<JoinPicks>({ keep: null, name: null, title: null });
  const [refreshKey, setRefreshKey] = useState(0);
  const announcePairGone = usePairGone();
  const leaveGonePair = () => {
    announcePairGone();
    onClose();
  };
  const { join, isJoining } = useJoinProfiles({
    onJoined: keptId => {
      onClose();
      onJoined(keptId);
    },
    onPairGone: leaveGonePair,
    onRefused: () => setRefreshKey(key => key + 1),
  });
  // A join on its way is not cancelled by closing the modal, so it does not close.
  const close = () => {
    if (!isJoining) onClose();
  };

  const failed = (retry: () => void): ReactNode => (
    <>
      <ModalV2Content>
        <SectionLoadError message="Couldn't read these two profiles." onRetry={retry} />
      </ModalV2Content>
      <JoinFooter onCancel={close} />
    </>
  );

  return (
    <SimpleModal isOpen onClose={close} title={JOIN_PROFILES_TITLE} className="md:max-w-[600px]">
      <ContentErrorBoundary
        label="join-profiles"
        fallback={failed}
        onError={error => {
          if (getRelayErrorCodes(error).some(code => PAIR_GONE_CODES.includes(code))) leaveGonePair();
        }}
      >
        <JoinFormLoader
          firstId={firstId}
          secondId={secondId}
          picks={picks}
          onPick={pick => setPicks(current => ({ ...current, ...pick }))}
          refreshKey={refreshKey}
          isJoining={isJoining}
          onJoin={join}
          onCancel={close}
        />
      </ContentErrorBoundary>
    </SimpleModal>
  );
}
