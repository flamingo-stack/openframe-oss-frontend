'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ContentErrorBoundary } from '@/app/components/shared';
import { mismatchWarning } from './primary-user-suggestion';
import type { PersonOption } from './requester-form';
import { RequesterHint } from './requester-hint';
import { usePickedDeviceUse } from './use-picked-device-use';

interface PrimaryUserMismatchProps {
  deviceId: string;
  requester: PersonOption;
}

function PrimaryUserMismatchQuery({ deviceId, requester }: PrimaryUserMismatchProps) {
  const warning = mismatchWarning(usePickedDeviceUse(deviceId), requester);
  return warning ? <RequesterHint tone="warning">{warning}</RequesterHint> : null;
}

function PrimaryUserMismatchReader(props: PrimaryUserMismatchProps) {
  if (useLoadingScope()) return null;
  return <PrimaryUserMismatchQuery {...props} />;
}

function PrimaryUserMismatchRead(props: PrimaryUserMismatchProps) {
  return (
    <LoadingSuspense label="Loading the device's primary user">
      <PrimaryUserMismatchReader {...props} />
    </LoadingSuspense>
  );
}

/** Under Device (Figma 8.2): its primary user is someone else than the requester. Only a warning, Save works. */
export function PrimaryUserMismatch(props: PrimaryUserMismatchProps) {
  return (
    <ContentErrorBoundary fallback={() => null}>
      <PrimaryUserMismatchRead {...props} />
    </ContentErrorBoundary>
  );
}
