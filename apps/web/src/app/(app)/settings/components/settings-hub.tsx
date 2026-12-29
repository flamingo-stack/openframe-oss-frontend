'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core';
import {
  ChartDonutIcon,
  ClipboardListIcon,
  ColorPaletteIcon,
  CompassIcon,
  Hierarchy02Icon,
  Logout01Icon,
  MailboxIcon,
  MonitorShieldIcon,
  PasscodeIcon,
  PiggyBankIcon,
  ShieldCheckIcon,
  ShieldKeyholeIcon,
  ShieldUserIcon,
  UsersGroupIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, LoadingWhen, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ComponentType, useState } from 'react';
import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import { useLogoutConfirmStore } from '@/app/(auth)/auth/stores/logout-confirm-store';
import { useBillingAccessGate } from '@/app/hooks/use-billing-access-gate';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { useHeldPermissions } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';
import { isOssTenantMode, isSaasTenantMode } from '@/lib/app-mode';
import { authApiClient } from '@/lib/auth-api-client';
import { BETA_BADGE } from '@/lib/beta-badge';
import { handleApiError } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { useIsBillingHidden } from '@/lib/use-billing-visibility';
import { AccountSettingsCard } from './account-settings-card';
import { BiometricLoginCard } from './biometric-login-card';
import { EditProfileModal } from './edit-profile-modal';
import { EmailVerificationBanner } from './email-verification-banner';
import { EmailVerificationModal } from './email-verification-modal';
import { SettingMenuItem } from './setting-menu-item';

interface SettingsNavItem {
  href: string;
  icon: ComponentType<{ size?: number }>;
  title: string;
  description: string;
  /** Stamp after the title — "Beta" while a section is behind a flag. */
  badge?: string;
  /**
   * RBAC (CU-17tkuw6b73x): what the card needs, with roles on; its page shows an access message without it
   * (`AreaGate`). The permission the backend checks on the page's own reads. Billing has its own gate.
   */
  view?: Permission;
}

const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  // An OSS tenant's AI settings and device guardrails, in one card. A SaaS tenant has Mingo's own pages for the AI
  // settings (Mingo › Customization, Mingo › Settings) and the next card, in this one's place, for the device ones.
  {
    href: routes.settings.aiSettings(),
    icon: ShieldCheckIcon,
    title: 'Guardrails & AI Settings',
    description: 'Configure AI assistant model and safety policies',
    view: 'SETTINGS_VIEW',
  },
  // SaaS, behind `remote-access-approval` as the tab was (CU-17tkuw6h6ep). First, as in the design: the flag is on in
  // every SaaS environment, so the loading grid draws it and nothing re-flows; with it off the grid loses its first cell.
  {
    href: routes.settings.deviceGuardrails(),
    icon: MonitorShieldIcon,
    title: 'Device Guardrails',
    description: 'Default remote access permission for every customer’s devices',
    view: 'REMOTE_SESSIONS_VIEW',
  },
  {
    href: routes.settings.architecture,
    icon: Hierarchy02Icon,
    title: 'Architecture Overview',
    description: 'Configure system architecture and infrastructure settings',
    view: 'SETTINGS_VIEW',
  },
  {
    href: routes.settings.employees,
    icon: UsersGroupIcon,
    title: 'Employees',
    description: 'Manage employee accounts, roles, and permissions',
    view: 'USERS_AND_ROLES_VIEW',
  },
  {
    href: routes.settings.roles(),
    icon: ShieldUserIcon,
    title: 'Roles',
    description: 'What each role may do, and who holds it',
    badge: BETA_BADGE,
    view: 'USERS_AND_ROLES_VIEW',
  },
  {
    href: routes.settings.apiKeys,
    icon: ShieldKeyholeIcon,
    title: 'API Keys Management',
    description: 'Generate and manage API access tokens',
    view: 'API_KEYS_VIEW',
  },
  {
    href: routes.settings.sso,
    icon: PasscodeIcon,
    title: 'SSO Configuration',
    description: 'Set up single sign-on providers and authentication',
    // The page's own read needs Manage: a provider's configuration comes with its client secret.
    view: 'SETTINGS_MANAGE',
  },
  {
    href: routes.settings.downloadApps,
    icon: CompassIcon,
    title: 'Download Apps',
    description: 'Install OpenFrame on desktop, iOS, and Android',
  },
  {
    href: routes.settings.branding,
    icon: ColorPaletteIcon,
    title: 'Branding',
    description: 'Your name and icons on the desktop app your customers use',
    badge: BETA_BADGE,
    view: 'SETTINGS_VIEW',
  },
  {
    href: routes.settings.troubleshooting,
    // The same glyph as a device's Device Logs tab: this is that view across the fleet.
    icon: ClipboardListIcon,
    title: 'Troubleshooting',
    description: 'Device logs across every device in your workspace',
    badge: BETA_BADGE,
    view: 'DEVICES_VIEW',
  },
  // The other two cells whose presence waits on an answer close the grid: drawn while the gates load, they are the cells
  // that leave when the gates say no, and nothing before them re-flows. Billing waits on its flag and the caller's role.
  {
    href: routes.settings.billingUsage(),
    icon: PiggyBankIcon,
    title: 'Billing & Usage',
    description: 'Subscription details, usage data, and payment settings',
  },
  // LAST: the newest flag, off on most environments, so it is the cell that leaves and nothing re-flows.
  {
    href: routes.settings.emailToTicket.list,
    icon: MailboxIcon,
    title: 'Email to ticket',
    description: 'Turn emails to your support mailboxes into tickets',
    badge: BETA_BADGE,
    view: 'TICKETS_VIEW',
  },
];

/**
 * Replaces the Billing & Usage card on builds where the payment UI is hidden
 * (see `billing-visibility.ts`). The destination page is the same one, degraded
 * to usage counters (`usage-view.tsx`), so the card keeps its place in the hub
 * with none of the billing wording.
 */
const USAGE_MENU_ITEM = {
  icon: ChartDonutIcon,
  title: 'Usage',
  description: 'Device and AI usage across your workspace',
} as const;

export function SettingsHub() {
  const { toast } = useToast();
  // Tri-state, not booleans: Billing is the conditional cell in the grid (the LAST one), so the loading grid draws it
  // and a "no" drops only the final cell.
  const billingsGate = useFeatureFlagGate('billings');
  // Billing & Usage is the workspace's money — owners and admins, nobody else.
  const billingAccessGate = useBillingAccessGate();
  const emailToTicketGate = useFeatureFlagGate('email-to-ticket');
  const brandingGate = useFeatureFlagGate('branding-settings');
  // Device Guardrails is a SaaS tenant's card: an OSS tenant's page neither waits on its flag nor shows it.
  const saas = isSaasTenantMode();
  const deviceGuardrailsGate = useRemoteAccessApprovalGate();
  // What the person may see, with roles on ('all' with roles off): a card for an area they have no View on leaves.
  const held = useHeldPermissions();
  const mobileShell = useIsMobileShell();
  const billingHidden = useIsBillingHidden();

  // The app mode and the shell are build constants, so this list — every card this build
  // can ever show — is known on the first render. It is what the loading grid draws, which
  // is why the shell check belongs here and not in `visibleItems` below: a card filtered
  // there alone would hold a placeholder slot it never fills.
  const defaultItems = SETTINGS_NAV_ITEMS.filter(item => {
    if (item.href === routes.settings.aiSettings()) {
      return !saas;
    }
    if (item.href === routes.settings.deviceGuardrails()) {
      return saas;
    }
    if (item.href === routes.settings.architecture) {
      return isOssTenantMode();
    }
    // Phone-only exclusion — that build already IS the app the page's mobile card
    // hands out. The desktop shell keeps the tile; see the page for why. Through the
    // hook because this list drives rendered output, including the loading grid.
    if (item.href === routes.settings.downloadApps) {
      return !mobileShell;
    }
    // Not at the end of the grid like the other two gated cells, so these two join once their flag says yes: drawn while
    // loading, they would shift the cards after them on every environment where the flag is off.
    if (item.href === routes.settings.roles()) {
      return typeof held !== 'string';
    }
    if (item.href === routes.settings.branding) {
      return brandingGate === 'on';
    }
    return true;
  });
  const gatesResolved =
    billingsGate !== 'loading' &&
    billingAccessGate !== 'loading' &&
    emailToTicketGate !== 'loading' &&
    brandingGate !== 'loading' &&
    (!saas || deviceGuardrailsGate !== 'loading') &&
    held !== 'loading';
  const visibleItems = defaultItems.filter(item => {
    if (item.view && typeof held !== 'string' && !held.has(item.view)) {
      return false;
    }
    if (item.href === routes.settings.deviceGuardrails()) {
      return deviceGuardrailsGate === 'on';
    }
    if (item.href === routes.settings.emailToTicket.list) {
      return emailToTicketGate === 'on';
    }
    if (item.href === routes.settings.billingUsage()) {
      return billingsGate === 'on' && billingAccessGate === 'allowed';
    }
    return true;
  });
  const openLogoutConfirm = useLogoutConfirmStore(state => state.open);
  const user = useAuthStore(state => state.user);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);

  const handleResendVerification = async () => {
    setIsSendingVerification(true);
    try {
      const response = await authApiClient.resendVerificationEmail(user?.email || '');

      if (!response.ok) {
        throw new Error(response.error || 'Failed to send verification email');
      }

      toast({
        title: 'Verification Email Sent',
        description: 'Please check your inbox and follow the link to verify your email.',
        variant: 'success',
        duration: 5000,
      });
    } catch (error) {
      handleApiError(error, toast, 'Failed to send verification email');
    } finally {
      setIsSendingVerification(false);
    }
  };

  return (
    <PageLayout
      title="Settings"
      className="min-h-full px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      contentClassName="gap-[var(--spacing-system-l)] content-lg:gap-[var(--spacing-system-xl)]"
    >
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        {/* Organization + Profile */}
        <AccountSettingsCard onEditProfile={() => setIsEditModalOpen(true)} />

        {user?.emailVerified === false && <EmailVerificationBanner onResend={() => setIsVerificationModalOpen(true)} />}

        {/* Native-shell-only; renders null on web/desktop and when biometrics are unavailable. */}
        <BiometricLoginCard />
      </div>

      {/* Navigation Cards Grid: until every gate has answered, the full default set this build can show (the app
          mode and the shell are known synchronously, so only Device Guardrails', Email to ticket's and Billing's
          presence and, with roles on, each card's View are in question), each card drawing
          itself in the loading scope, rather than a lone cell wedged between real cards. */}
      <LoadingWhen
        loading={!gatesResolved}
        label="Loading settings"
        className="grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2"
      >
        {(gatesResolved ? visibleItems : defaultItems).map(item => {
          // The phone's card names no billing (`isBillingHidden()`, through the hook).
          const {
            icon: Icon,
            title,
            description,
          } = item.href === routes.settings.billingUsage() && billingHidden ? USAGE_MENU_ITEM : item;
          return (
            <SettingMenuItem
              key={item.href}
              href={item.href}
              icon={<Icon size={24} />}
              title={title}
              description={description}
              badge={item.badge ? <Tag as="span" label={item.badge} variant="warning" /> : undefined}
            />
          );
        })}
      </LoadingWhen>

      {/* Log Out — pinned to the bottom-left of the page, on an OSS tenant only: its desktop
          has no other (no user cell in the header, the burger menu is the phone's). The
          Mingo-first shell logs out from its account menu (sidebar and phone drawer). */}
      {isOssTenantMode() && (
        <div className="mt-auto">
          <Button variant="outline" onClick={openLogoutConfirm} leftIcon={<Logout01Icon className="text-ods-error" />}>
            Log Out
          </Button>
        </div>
      )}

      {/* Modals */}
      {user && (
        <>
          <EditProfileModal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} user={user} />
          <EmailVerificationModal
            open={isVerificationModalOpen}
            onOpenChange={setIsVerificationModalOpen}
            userEmail={user.email}
            onSubmit={handleResendVerification}
            isSending={isSendingVerification}
          />
        </>
      )}
    </PageLayout>
  );
}
