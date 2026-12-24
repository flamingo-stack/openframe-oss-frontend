'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ModalV2Content,
  type RadioGroupBlockOption,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { joinProfilesModal_profile$key } from '@/__generated__/joinProfilesModal_profile.graphql';
import type {
  joinProfilesModalQuery as JoinPreviewsQueryType,
  joinProfilesModalQuery$data,
} from '@/__generated__/joinProfilesModalQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { getRelayErrorCodes } from '@/lib/handle-api-error';
import { Choice } from './join-choice';
import { JoinFooter } from './join-footer';
import { JOIN_FORM_CLASSES, JoinForm, type JoinPair, type JoinPicks } from './join-form';
import { JOIN_PROFILES_TITLE, type JoinProfile } from './join-texts';
import { useJoinProfiles, usePairGone } from './use-join-profiles';

/**
 * Both ways the pair can be joined, in one read (CONTRACT.md 0.12 §1 `joinPreview`): what moves is counted on the
 * profile that folds, so the other choice of "Join into" has its own counts, and picking it asks nothing.
 */
const joinProfilesModalQuery = graphql`
  query joinProfilesModalQuery($firstId: ID!, $secondId: ID!) {
    intoFirst: joinPreview(keepId: $firstId, foldId: $secondId) {
      keep {
        ...joinProfilesModal_profile
      }
      fold {
        ...joinProfilesModal_profile
      }
      suggestedKeepId
      blockedBy
      moves {
        directoryAccounts
        devices
        phones
        aliases
        tickets
      }
    }
    intoSecond: joinPreview(keepId: $secondId, foldId: $firstId) {
      moves {
        directoryAccounts
        devices
        phones
        aliases
        tickets
      }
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

function toJoinPair({ intoFirst, intoSecond }: joinProfilesModalQuery$data): JoinPair {
  return {
    first: readProfile(intoFirst.keep),
    second: readProfile(intoFirst.fold),
    suggestedKeepId: intoFirst.suggestedKeepId,
    blockedBy: intoFirst.blockedBy,
    movesIntoFirst: intoFirst.moves,
    movesIntoSecond: intoSecond.moves,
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
  const data = useLazyLoadQuery<JoinPreviewsQueryType>(
    joinProfilesModalQuery,
    { firstId, secondId },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${refreshKey}` },
  );
  return <JoinForm {...form} pair={toJoinPair(data)} />;
}

const UNREAD_OPTIONS: RadioGroupBlockOption[] = [
  { value: 'first', label: null },
  { value: 'second', label: null },
];

/** In a loading scope the form draws its loading form, Cancel live; out of it, the read. */
function JoinFormReader(props: JoinFormReadProps) {
  if (!useLoadingScope()) return <JoinFormQuery {...props} />;
  return (
    <>
      <ModalV2Content className={JOIN_FORM_CLASSES}>
        <TextLineSkeleton type="h4" lines={2} />
        <Choice label="Join into" value={undefined} options={UNREAD_OPTIONS} />
        <TextLineSkeleton type="h6" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </ModalV2Content>
      <TextLineSkeleton type="h6" lines={2} />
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
 * Join Profiles (Figma "IAM" 2.3, 2.5, 4.2, 4.6, 10.5): which of the two profiles stays, how the name and the title
 * come out, what comes over and what cannot be undone, then one click. Opened from a possible duplicate and from Link
 * Accounts, mounted only while open. A clean preview is not a promise: `joinProfiles` checks again.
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
