/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  type AuthSsoProvider,
  CreateOrganizationForm,
  LoginForm,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRef, useState } from 'react';
import { DomainSuggestions } from '@/app/(auth)/auth/components/domain-suggestions';
import { RecaptchaNotice } from '@/app/(auth)/auth/components/recaptcha-notice';
import {
  getPasswordError,
  INVALID_EMAIL_ERROR,
  isValidPersonName,
  normalizePersonName,
  ORG_NAME_ERROR,
  ORG_NAME_REGEX,
  PASSWORDS_DO_NOT_MATCH_ERROR,
  PERSON_NAME_ERROR,
  VALID_EMAIL_REGEX,
} from '@/app/(auth)/auth/constants/registration-validation';
import { useOrganizationDomain } from '@/app/(auth)/auth/hooks/use-organization-domain';
import {
  BLOCKED_EMAIL_DOMAIN_MESSAGE,
  useEmailAvailability,
} from '@/app/(auth)/auth/hooks/use-registration-availability';
import { isSharedAuthUi } from '@/lib/app-mode';
import { SAAS_DOMAIN_SUFFIX } from '@/lib/auth-api-client';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/legal-urls';
import { pushSignupStarted } from '@/lib/posthog/posthog-events';
import { runtimeEnv } from '@/lib/runtime-config';

interface CreateOrganizationSectionProps {
  /**
   * Submits the whole signup in one call. Organization and personal details are collected on the
   * same screen now, so there is no intermediate hand-off through storage.
   */
  onRegister: (payload: {
    orgName: string;
    domain: string;
    email: string;
    firstName: string;
    lastName: string;
    password: string;
    prNumber?: number;
  }) => void;
  /** Provider buttons, rendered under the email field on step one; they need nothing typed. */
  ssoProviders?: AuthSsoProvider[];
  /** The providers are still being read: `ssoProviders` are the ones that may be offered, drawn as boxes. */
  ssoProvidersLoading?: boolean;
  /**
   * Provider sign-up with nothing filled in. Runs the shared SSO login: the server resolves the
   * tenant from the asserted identity and, finding no account, routes to the page that collects
   * the organization — so the provider supplies the identity rather than the form doing it first.
   */
  onSsoLogin?: (provider: AuthSsoProvider) => void;
  isLoading?: boolean;
  /** The email field's first value (`/auth?email=`, `signup-email-seed.ts`). */
  initialEmail?: string;
  /**
   * The app shells: step one hands the email to the browser instead of opening step two, which the
   * shell could not submit (`signup-in-browser.ts`). The providers stay in the app.
   */
  onContinueInBrowser?: (email: string) => void;
}

const CONTINUES_IN_BROWSER_NOTICE =
  'Sign-up with email finishes in your browser. Come back here to log in once your organization is created.';

/**
 * Wires the shared forms to the sign-up flow, in two steps on one screen: the email that unlocks the
 * rest and the providers, then the organization and account details.
 *
 * Owns the email, organization-name and credential state plus live email availability. The whole
 * subdomain concern — sanitizing, live and submit-time availability, and the tenant-registration
 * capacity case — belongs to `useOrganizationDomain`, shared with the two SSO screens so all three
 * answer it identically. Delegates submission upward.
 */
export function CreateOrganizationSection({
  onRegister,
  ssoProviders,
  ssoProvidersLoading,
  onSsoLogin,
  isLoading,
  initialEmail = '',
  onContinueInBrowser,
}: CreateOrganizationSectionProps) {
  const isSharedAuth = isSharedAuthUi();

  const [email, setEmail] = useState(initialEmail);
  const [organizationName, setOrganizationName] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Dev environments only: links the registration to a PR so the tenant lands on that preview.
  const [prNumber, setPrNumber] = useState('');
  const showPrNumber = runtimeEnv.prNumberEnabled();
  // Email first, then everything else. The providers under the email need nothing typed, so this
  // step is also the one that keeps them reachable on a cold screen.
  const [step, setStep] = useState<'email' | 'details'>('email');
  // Funnel event, fired once when the user commits to the details step — the "signup started"
  // edge of the password funnel.
  const signupStartedFired = useRef(false);
  const isEmailValid = VALID_EMAIL_REGEX.test(email.trim());
  const isOrgNameValid = ORG_NAME_REGEX.test(organizationName.trim());

  const emailStatus = useEmailAvailability(email);
  const isEmailBlocked = emailStatus === 'taken' || emailStatus === 'blocked' || emailStatus === 'checking';

  const domainField = useOrganizationDomain(organizationName);

  const isOrganizationValid =
    isEmailValid &&
    !isEmailBlocked &&
    isOrgNameValid &&
    !!domainField.domain.trim() &&
    !domainField.isBlocked &&
    agreedToTerms;

  const passwordError = getPasswordError(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const isDetailsValid =
    isOrganizationValid &&
    isValidPersonName(firstName) &&
    isValidPersonName(lastName) &&
    !passwordError &&
    passwordsMatch;

  const handleSubmit = async () => {
    if (!isDetailsValid || domainField.isChecking) return;
    const tenantDomain = await domainField.confirmAvailability();
    if (!tenantDomain) return;
    onRegister({
      orgName: organizationName.trim(),
      domain: tenantDomain,
      email: email.trim(),
      firstName: normalizePersonName(firstName),
      lastName: normalizePersonName(lastName),
      password,
      ...(showPrNumber && prNumber ? { prNumber: Number(prNumber) } : {}),
    });
  };

  const emailStatusMessage = !isEmailValid
    ? undefined
    : emailStatus === 'checking'
      ? { message: 'Checking availability…', variant: 'muted' as const } // loading-standard-ok(LOADING_TEXT): the field's live availability status, not a loading state
      : emailStatus === 'taken'
        ? { message: 'This email is already registered. Sign in instead.', variant: 'error' as const }
        : emailStatus === 'blocked'
          ? { message: BLOCKED_EMAIL_DOMAIN_MESSAGE, variant: 'error' as const }
          : emailStatus === 'available'
            ? { message: 'Email is available', variant: 'success' as const }
            : undefined;

  // Step one: the email that unlocks the rest, then the providers. Reuses the login shape so both
  // tabs present the same thing on arrival — email first, providers under it.
  if (step === 'email') {
    return (
      <LoginForm
        title="Create Organization"
        subtitle="Set up OpenFrame for your MSP or IT team."
        email={email}
        onEmailChange={setEmail}
        loading={isLoading}
        emailStatus={emailStatusMessage}
        ssoProviders={ssoProviders ?? []}
        ssoProvidersLoading={ssoProvidersLoading}
        onSsoClick={provider => onSsoLogin?.(provider)}
        notice={onContinueInBrowser ? CONTINUES_IN_BROWSER_NOTICE : undefined}
        onSubmitClick={() => {
          if (onContinueInBrowser) {
            // The browser's sign-up page fires `signup_started` itself when the person goes on there.
            onContinueInBrowser(email.trim());
            return;
          }
          if (!signupStartedFired.current) {
            signupStartedFired.current = true;
            pushSignupStarted();
          }
          setStep('details');
        }}
        submitLabel={onContinueInBrowser ? 'Continue in Browser' : 'Continue'}
        // Waits for the debounced availability check to SETTLE, not merely to be un-blocked: an
        // untouched `idle` also passes `!isEmailBlocked`, and leaving on it strands the user on
        // step two, where the address is read-only and a late `taken` can never be corrected.
        // `error` passes so a failed check does not block signup; the server re-validates anyway.
        submitDisabled={!isEmailValid || emailStatus === 'idle' || emailStatus === 'checking' || isEmailBlocked}
        errors={{ email: email.trim() && !isEmailValid ? INVALID_EMAIL_ERROR : undefined }}
        legalLinks={{ termsUrl: TERMS_URL, privacyPolicyUrl: PRIVACY_POLICY_URL }}
      />
    );
  }

  return (
    <>
      <CreateOrganizationForm
        email={email}
        emailReadOnly
        organizationName={organizationName}
        domain={domainField.domain}
        agreedToTerms={agreedToTerms}
        firstName={firstName}
        lastName={lastName}
        password={password}
        confirmPassword={confirmPassword}
        onOrganizationNameChange={setOrganizationName}
        onDomainChange={domainField.setDomain}
        onAgreedToTermsChange={setAgreedToTerms}
        onFirstNameChange={setFirstName}
        onLastNameChange={setLastName}
        onPasswordChange={setPassword}
        onConfirmPasswordChange={setConfirmPassword}
        onSubmit={handleSubmit}
        onBack={() => setStep('email')}
        submitLabel="Create Account"
        submitDisabled={!isDetailsValid}
        loading={isLoading || domainField.isChecking}
        domainSuffix={isSharedAuth ? `.${SAAS_DOMAIN_SUFFIX}` : undefined}
        termsUrl={TERMS_URL}
        privacyPolicyUrl={PRIVACY_POLICY_URL}
        domainStatus={domainField.statusMessage}
        domainSlot={
          domainField.suggestions.length > 0 ? (
            <DomainSuggestions suggestions={domainField.suggestions} onSelect={domainField.setDomain} />
          ) : undefined
        }
        errors={{
          firstName: firstName.trim() && !isValidPersonName(firstName) ? PERSON_NAME_ERROR : undefined,
          lastName: lastName.trim() && !isValidPersonName(lastName) ? PERSON_NAME_ERROR : undefined,
          password: password ? passwordError : undefined,
          confirmPassword:
            confirmPassword.length > 0 && password !== confirmPassword ? PASSWORDS_DO_NOT_MATCH_ERROR : undefined,
          organizationName: organizationName.trim() && !isOrgNameValid ? ORG_NAME_ERROR : undefined,
          domain: domainField.formatError,
        }}
      >
        {showPrNumber && (
          <Input
            label="PR Number (optional)"
            placeholder="Enter PR Number"
            inputMode="numeric"
            value={prNumber}
            disabled={isLoading}
            // Digits only — typing or pasting anything else (minus sign included) is stripped.
            onChange={event => setPrNumber(event.target.value.replace(/\D/g, ''))}
          />
        )}
      </CreateOrganizationForm>
      <RecaptchaNotice className="text-center" />
    </>
  );
}
