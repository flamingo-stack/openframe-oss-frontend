'use client';

import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { SECRET_LOAD_FAILED } from '../hooks/use-install-command';

/**
 * Takes the place of an install command whose registration secret could not be read: without the key the command
 * cannot enroll a device, so it is not drawn at all, and this says why and asks for the secret again. One component
 * for every page that shows the command (New Device, onboarding, the setup wizard, the outdated-client banner), so
 * they say the same thing.
 */
export function RegistrationSecretError({ onRetry }: { onRetry: () => void }) {
  return <SectionLoadError message={`${SECRET_LOAD_FAILED}.`} onRetry={onRetry} />;
}
