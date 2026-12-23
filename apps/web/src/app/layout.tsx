import { RouteStyles } from '@flamingo-stack/openframe-frontend-core/route-styles';
import { workAreaShareSeedScript } from '@flamingo-stack/openframe-frontend-core/utils';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PublicEnvScript } from 'next-runtime-env';
import { setupUnknownSeedScript } from '@/app/(app)/setup/lib/setup-done';
import { DevTicketObserver } from '@/app/(auth)/auth/components/dev-ticket-observer';
import { announcementSeedScript } from '@/lib/announcement-cache';
import { NatsAppProvider } from '@/lib/nats/nats-app-provider';
import {
  MANHATTAN_WORK_AREA_STORAGE_KEY,
  manhattanChatClosedSeedScript,
  mingoChatRestoringSeedScript,
  sidebarWidthFoucScript,
} from '@/lib/navigation-sidebar-state';
import { Toaster } from '@/lib/openframe-core-ui';
import { DesktopAnalytics } from '@/lib/posthog/desktop-analytics';
import { PostHogAnalyticsBridge } from '@/lib/posthog/posthog-analytics-bridge';
import { runtimeEnv } from '@/lib/runtime-config';
import { signupEmailSeedScript } from '@/lib/signup-email-seed';
import { signupStartedInSeedScript } from '@/lib/signup-started-in';
import { superUserSeedScript } from '@/lib/super-user-seed';
import { getAppUrl } from '@/lib/utils';
import { FeatureFlagsLoader } from '../components/feature-flags-loader';
import { RouteGuard } from '../components/route-guard';
import { isAuthEnabled, isSaasTenantMode } from '../lib/app-mode';
import { QueryClientProvider } from '../lib/query-client-provider';
import { RelayProvider } from '../lib/relay';
import { AppAgentIdentityProvider } from './components/agent-identity-root';
import { landingPaths } from './components/app-shell-chrome';
import { AppUpdateGate, HiddenWhileUpdateRequired } from './components/app-update-gate';
import { BiometricLockBoundary } from './components/biometric-lock-boundary';
import { DeploymentInitializer } from './components/deployment-initializer';
import { DevicesViewConfig } from './components/devices-view-config';
import { EmbedShimRegistration } from './components/embed-shim-registration';
import { GoogleTagManager } from './components/google-tag-manager';
import { NativeShellInitializer } from './components/native-shell-initializer';
import { NotificationsDataProvider } from './components/notifications/notifications-data-provider';
import { OfflineBanner } from './components/offline-banner';
import { RegistrationAttributionCapture } from './components/registration-attribution-capture';
import { HydratorBoundary } from './components/shared/hydrator-boundary';
import { TokenFreshnessWatcher } from './components/token-freshness-watcher';

export const metadata: Metadata = {
  metadataBase: new URL(getAppUrl()),

  title: {
    default: 'OpenFrame - AI-Driven Open-Source OS for MSPs',
    template: '%s | OpenFrame',
  },

  description:
    'Swap bloated vendor tools for open ones. Automate the boring crap. Take your margin back. AI-driven open-source OS for MSPs.',

  keywords: ['OpenFrame', 'MSP', 'managed service provider', 'open source', 'AI', 'automation', 'vendor tools', 'RMM'],

  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: getAppUrl(),
    siteName: 'OpenFrame',
    title: 'OpenFrame - AI-Driven Open-Source OS for MSPs',
    description:
      'Swap bloated vendor tools for open ones. Automate the boring crap. Take your margin back. AI-driven open-source OS for MSPs.',
    images: [
      {
        url: '/assets/openframe/og-image.png',
        width: 1200,
        height: 630,
        alt: 'OpenFrame - AI-Driven Open-Source OS for MSPs',
      },
    ],
  },

  twitter: {
    card: 'summary_large_image',
    title: 'OpenFrame - AI-Driven Open-Source OS for MSPs',
    description: 'Swap bloated vendor tools for open ones. Automate the boring crap. Take your margin back.',
    images: ['/assets/openframe/twitter-image.png'],
  },

  icons: {
    icon: [
      { url: '/assets/openframe/favicon.svg', type: 'image/svg+xml' },
      { url: '/assets/openframe/favicon.ico', sizes: '48x48', type: 'image/x-icon' },
      { url: '/assets/openframe/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/assets/openframe/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    shortcut: [{ url: '/assets/openframe/favicon.ico', type: 'image/x-icon' }],
    apple: [{ url: '/assets/openframe/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    other: [
      {
        rel: 'mask-icon',
        url: '/assets/openframe/favicon.svg',
      },
    ],
  },

  manifest: '/assets/openframe/site.webmanifest',

  other: {
    'theme-color': '#161616', // ODS background color (--ods-system-greys-background)
  },
};

// The viewport MUST be declared here, not as a manual <meta> in <head>: with no
// `viewport` export Next injects its own default tag after the manual one, and
// WebKit applies the last tag — which silently dropped maximum-scale and
// viewport-fit. Scale is pinned only in static-export (native WebView shell)
// builds to kill WebKit's focus-on-input auto-zoom; the web build keeps
// default scaling so browser pinch-zoom stays available.
export function generateViewport(): Viewport {
  const isStaticExport = process.env.OPENFRAME_BUILD_TARGET === 'export';
  return {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    ...(isStaticExport ? { maximumScale: 1, userScalable: false } : {}),
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Static-export (native-shell) builds have no server to populate
  // next-runtime-env, so the Capacitor/Tauri shell injects window.__ENV before
  // the bundle loads. The SSR/standalone web build keeps <PublicEnvScript />.
  const isStaticExport = process.env.OPENFRAME_BUILD_TARGET === 'export';
  return (
    <html lang="en" suppressHydrationWarning className="dark">
      <head>
        {!isStaticExport && <PublicEnvScript />}
        {/* Seeds the sidebar width before first paint so the real `NavigationSidebar`
            honors the persisted collapsed state instead of flashing expanded. The
            server cannot read localStorage, so this is the only channel by which the
            preference reaches the first frame — and the only thing that keeps the
            width out of the markup, where it was a hydration mismatch. */}
        {/* React's dangerouslySetInnerHTML requires the __html key */}
        <script
          dangerouslySetInnerHTML={{
            // The Manhattan v2 divider's place too, so the first paint draws the split where the user left it,
            // and the chat column the user closed, so the first paint draws the page alone (CU-17tkuw66xzn).
            // The super user strip's room (`super-user-seed.ts`) in every mode, as the strip mounts in every
            // shell; it marks nothing unless the stored session was a super user's. The hub announcement's room
            // (`announcement-cache.ts`), for a stored one that would draw a bar here (CU-17tkuw69v1p). `/auth?email=`
            // leaves the address here, before GTM and the attribution read it (`signup-email-seed.ts`), and so does
            // the desktop hand-off's `started_in`, kept for the sign-up in this tab (`signup-started-in.ts`). A landing
            // page's skeleton stays off the screen for a user who may owe the setup (`setup-done.ts`, CU-17tkuw6gbbk).
            __html:
              sidebarWidthFoucScript(isSaasTenantMode()) +
              (isSaasTenantMode()
                ? workAreaShareSeedScript(MANHATTAN_WORK_AREA_STORAGE_KEY) +
                  manhattanChatClosedSeedScript() +
                  mingoChatRestoringSeedScript()
                : '') +
              setupUnknownSeedScript(landingPaths()) +
              superUserSeedScript() +
              announcementSeedScript(runtimeEnv.libPlatform()) +
              signupEmailSeedScript() +
              signupStartedInSeedScript(),
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen font-body antialiased" data-app-type="openframe">
        {/* The complete Tailwind sheet, inline in every page's HTML (the lib's route-styles, `complete`). The app
            mode comes at runtime, so pages prerender as oss-tenant: a per-route sheet would miss the SaaS shell's
            classes, and a SaaS page would paint unstyled until the complete sheet loaded. */}
        <RouteStyles complete />
        <GoogleTagManager noscriptFallback={!isStaticExport} />
        <RegistrationAttributionCapture />
        <EmbedShimRegistration />
        <DeploymentInitializer />
        <NativeShellInitializer />
        <TokenFreshnessWatcher />
        <PostHogAnalyticsBridge />
        {/* Its own boundary: it reads search params (see the dev-ticket observer's below). */}
        <HydratorBoundary>
          <DesktopAnalytics />
        </HydratorBoundary>
        <RelayProvider>
          <QueryClientProvider>
            {/* Its own boundary, and it is load-bearing. This reads `?devTicket=`,
                and `useSearchParams()` bails out to client rendering during the
                static prerender — which `next build` treats as an error unless
                there is a Suspense boundary to bail out to. Sitting in the root
                layout, it is above every page, so without this the build fails on
                EVERY statically generated page rather than on anything that looks
                related to dev tickets. Only a production build raises it; a dev
                build renders nothing statically and stays quiet. */}
            {/* The env flag mounts it even when auth pages are off (saas-tenant):
                dev-ticket login exists precisely to point a local tenant build at
                a remote tenant, and that mode has no auth pages of its own. */}
            {(isAuthEnabled() || runtimeEnv.enableDevTicketObserver()) && (
              <HydratorBoundary>
                <DevTicketObserver />
              </HydratorBoundary>
            )}
            {/* Above NATS and the biometric gate: a refused bundle can do nothing
                below it, so nothing below it mounts. */}
            <AppUpdateGate>
              <NatsAppProvider>
                <BiometricLockBoundary>
                  <FeatureFlagsLoader>
                    {/* Above the notifications: their popups render beside `children`,
                        and a Mingo tile draws the agent's mark. */}
                    <AppAgentIdentityProvider>
                      <NotificationsDataProvider>
                        <RouteGuard>
                          {/* No app-wide Suspense boundary around `children` — the one
                              that used to be here drew `AppShellSkeleton`, and with the
                              skeleton retired an empty one would only widen the blast
                              radius: anything suspending below would blank the chrome
                              along with the page. The boundary inside `<main>` catches
                              that in the content area instead, and each root-layout
                              component that reads search params carries its own. */}
                          <DevicesViewConfig>
                            <div className="relative flex min-h-screen flex-col">{children}</div>
                          </DevicesViewConfig>
                        </RouteGuard>
                      </NotificationsDataProvider>
                    </AppAgentIdentityProvider>
                  </FeatureFlagsLoader>
                </BiometricLockBoundary>
              </NatsAppProvider>
            </AppUpdateGate>
          </QueryClientProvider>
        </RelayProvider>
        <HiddenWhileUpdateRequired>
          <OfflineBanner />
          <Toaster />
        </HiddenWhileUpdateRequired>
      </body>
    </html>
  );
}
