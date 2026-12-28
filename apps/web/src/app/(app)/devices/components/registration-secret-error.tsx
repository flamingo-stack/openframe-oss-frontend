'use client';

import { ErrorState } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { SECRET_LOAD_FAILED } from '../hooks/use-install-command';

/**
 * Takes the place of an install command whose registration secret could not be read: without the key the command
 * cannot enroll a device, so it is not drawn at all, and this says why and asks for the secret again. One component
 * for every page that shows the command (New Device, onboarding, the setup wizard, the outdated-client banner), so
 * they say the same thing.
 *
 * The lib's error card, not the app's `SectionLoadError` strip: the command is gone rather than kept beside a note,
 * and installing is blocked until the key arrives. `p-0` drops the card's page-level outer padding so it sits where
 * the command box would.
 */
export function RegistrationSecretError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status">
      <ErrorState
        title="Secret unavailable"
        message={`${SECRET_LOAD_FAILED}.`}
        showRetry
        onRetry={onRetry}
        containerClassName="p-0"
      />
    </div>
  );
}
