'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { PasswordResetForm } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ComponentProps, useEffect, useState } from 'react';
import { BackToLoginShell } from '@/app/(auth)/auth/components/standalone-auth-shell';
import { usePasswordPair } from '@/app/(auth)/auth/hooks/use-password-pair';
import { noop } from '@/app/components/shared/no-next-page';
import { authApiClient, getAuthFailureMessage } from '@/lib/auth-api-client';

type ResetFormProps = ComponentProps<typeof PasswordResetForm>;

/** An empty, inert form: what every field reads before the reset token is read. */
const EMPTY_RESET_FORM = {
  password: '',
  confirmPassword: '',
  onPasswordChange: noop,
  onConfirmPasswordChange: noop,
  onSubmit: noop,
  onCancel: noop,
  onBackToLogin: noop,
  submitDisabled: true,
} satisfies ResetFormProps;

/**
 * The password reset screen: the shell and its Back to login footer render at once; only the form waits for the URL
 * (the reset token). `useSearchParams` bails out to the client during the static prerender, so the form stands in
 * empty and inert, in a loading scope, until the token is read.
 */
export default function PasswordResetPage() {
  const router = useRouter();
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- older than the rule: use routes.* when you work on this
  const handleBack = () => router.push('/auth');
  return (
    <BackToLoginShell onBack={handleBack}>
      <PasswordResetContent onBack={handleBack} />
    </BackToLoginShell>
  );
}

/** The form, with its own boundary: in its scope the reader draws the form empty and inert. */
function PasswordResetContent(props: { onBack: () => void }) {
  return (
    <LoadingSuspense label="Loading password reset">
      <PasswordResetContentReader {...props} />
    </LoadingSuspense>
  );
}

function PasswordResetContentReader(props: { onBack: () => void }) {
  if (useLoadingScope()) return <PasswordResetForm {...EMPTY_RESET_FORM} />;
  return <PasswordResetContentLive {...props} />;
}

function PasswordResetContentLive({ onBack: handleBack }: { onBack: () => void }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  const token = searchParams.get('token');

  const { isValid, errors, ...pair } = usePasswordPair();
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      toast({
        title: 'Invalid Reset Link',
        description: 'No reset token provided. Please use the link from your password reset email.',
        variant: 'destructive',
      });
      // oxlint-disable-next-line eslint-js/no-restricted-syntax -- older than the rule: use routes.* when you work on this
      router.push('/auth');
    }
  }, [token, router, toast]);

  const handleSubmit = async () => {
    if (!token || !isValid) return;

    setIsLoading(true);

    try {
      const response = await authApiClient.confirmPasswordReset({
        token,
        newPassword: pair.password,
      });

      if (!response.ok) {
        throw new Error(getAuthFailureMessage(response, 'Failed to reset password'));
      }

      toast({
        title: 'Password Reset Successful!',
        description: 'Your password has been updated. Redirecting to login...',
        variant: 'success',
      });

      setTimeout(() => {
        // oxlint-disable-next-line eslint-js/no-restricted-syntax -- older than the rule: use routes.* when you work on this
        router.push('/auth');
      }, 2000);
    } catch (error) {
      console.error('Password reset error:', error);
      toast({
        title: 'Reset Failed',
        description:
          error instanceof Error
            ? error.message
            : 'Failed to reset password. Please try again or request a new reset link.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PasswordResetForm
      {...EMPTY_RESET_FORM}
      {...pair}
      onSubmit={handleSubmit}
      onCancel={handleBack}
      onBackToLogin={handleBack}
      submitDisabled={!isValid}
      loading={isLoading}
      errors={errors}
    />
  );
}
