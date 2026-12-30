'use client';

import { noop } from '@/app/components/shared/no-next-page';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { AllSetStep } from '../steps/all-set-step';
import { WelcomeStep } from '../steps/welcome-step';
import { SetupFrame } from './setup-frame';

/**
 * The wizard's screen while its data is read: the screen it opens on, as the progress already in the store
 * tells it, static copy with its button inert. "Everything is set up" for a workspace set up (an admin after
 * the first, a tour reset), the welcome screen for one still to set up, and a skeleton of the screen before the
 * progress answers, so no wait shows a screen the wizard is not going to open: that skeleton too in a set-up workspace
 * for a person without Mingo, who is only sent on from here (`useSetupPending`). Rendered in a loading scope by the
 * wizard's boundary, by the wizard itself and by the shell's page slot (the page held until the flags answer, and the
 * server's HTML), so every wait before the wizard is one screen.
 *
 * Its own module: the shell imports it, and the wizard's steps stay out of the shell's bundle.
 */
export function SetupLoadingFrame() {
  const tenant = useOnboardingStore(state => state.tenant);
  const noMingo = useMingoHidden();
  if (!tenant || (tenant.completed && noMingo)) {
    return (
      <SetupFrame step="welcome">
        <WelcomeStep onContinue={noop} loading />
      </SetupFrame>
    );
  }
  return tenant.completed ? (
    <SetupFrame step="all-set">
      <AllSetStep onStart={noop} starting={false} />
    </SetupFrame>
  ) : (
    <SetupFrame step="welcome">
      <WelcomeStep onContinue={noop} />
    </SetupFrame>
  );
}
